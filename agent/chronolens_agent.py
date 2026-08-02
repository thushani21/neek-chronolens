# agent/chronolens_agent.py
import json
import uuid
import anthropic
from dotenv import load_dotenv

load_dotenv()

client = anthropic.Anthropic()

sessions = {}

def get_or_create_session(session_id: str):
    if session_id not in sessions:
        sessions[session_id] = {
            "probs": None,
            "confidence": None,
            "evidence_notes": [],
            "messages": [],
            "status": "active"
        }
    return sessions[session_id]

def get_current_estimate(session_id: str):
    state = get_or_create_session(session_id)
    return {
        "probs": state["probs"],
        "confidence": state["confidence"],
        "evidence_notes": state["evidence_notes"]
    }

def update_estimate(session_id: str, new_evidence: str, adjusted_probs: dict):
    state = get_or_create_session(session_id)
    state['probs'] = adjusted_probs
    state['confidence'] = max(adjusted_probs.values())
    state['evidence_notes'].append(new_evidence)
    return {
        "probs": state["probs"],
        "confidence": state["confidence"],
        "evidence_notes": state["evidence_notes"]
    }

def get_historical_context(decade: str):
    context_cards = {
        '1930s': "The 1930s were defined by the Great Depression, early color photography experiments, and Art Deco design.",
        '1940s': "The 1940s were dominated by WWII, rationing, and utilitarian fashion and design.",
        '1950s': "The 1950s saw post-war economic growth, the rise of suburban life, and bold consumer product design.",
        '1960s': "The 1960s brought the space race, countercultural movements, and vivid, saturated color photography.",
        '1970s': "The 1970s featured muted earth-tone color palettes, disco culture, and the energy crisis."
    }
    return context_cards.get(decade, "No context available for this decade.")

tools = [
    {
        "name": "get_current_estimate",
        "description": "Get the model's current decade probability distribution and confidence score.",
        "input_schema": {
            "type": "object",
            "properties": {"session_id": {"type": "string", "description": "The session ID."}},
            "required": ["session_id"]
        }
    },
    {
        "name": "ask_clarifying_question",
        "description": "Ask the user a targeted clarifying question to help narrow down the decade estimate.",
        "input_schema": {
            "type": "object",
            "properties": {"question": {"type": "string", "description": "The clarifying question to ask."}},
            "required": ["question"]
        }
    },
    {
        "name": "update_estimate",
        "description": "Update the decade probability distribution based on new evidence.",
        "input_schema": {
            "type": "object",
            "properties": {
                "session_id": {"type": "string"},
                "new_evidence": {"type": "string"},
                "adjusted_probs": {"type": "object"}
            },
            "required": ["session_id", "new_evidence", "adjusted_probs"]
        }
    },
    {
        "name": "get_historical_context",
        "description": "Get a short historical context summary for a given decade.",
        "input_schema": {
            "type": "object",
            "properties": {"decade": {"type": "string"}},
            "required": ["decade"]
        }
    }
]

SYSTEM_PROMPT_TEMPLATE = """You are the ChronoLens dating agent. You can see the uploaded photograph above.
The current decade probability distribution is: {initial_probs}.
Confidence is low, so ask targeted clarifying questions about SPECIFIC things you actually observe in
THIS photo — clothing, vehicles, objects, setting, print quality — not generic questions.

IMPORTANT: After the user answers, you MUST call update_estimate with a revised distribution BEFORE
asking another question.

Once confidence is reasonably high (over 50%), stop and give a final answer.

Session ID for tool calls: {session_id}"""


def _process_claude_turn(session_id: str, messages: list):
    response = client.messages.create(
        model="claude-sonnet-4-5",
        max_tokens=1024,
        tools=tools,
        messages=messages
    )
    messages.append({"role": "assistant", "content": response.content})

    tool_use_blocks = [b for b in response.content if b.type == "tool_use"]

    if not tool_use_blocks:
        final_text = "".join([b.text for b in response.content if b.type == "text"])
        return {"type": "final", "text": final_text}

    question_block = next((b for b in tool_use_blocks if b.name == "ask_clarifying_question"), None)
    if question_block:
        sessions[session_id]["pending_tool_use_id"] = question_block.id
        return {"type": "question", "question": question_block.input["question"]}

    tool_results = []
    for tool_block in tool_use_blocks:
        name, tool_input = tool_block.name, tool_block.input
        if name == "get_current_estimate":
            result = get_current_estimate(tool_input["session_id"])
        elif name == "update_estimate":
            result = update_estimate(tool_input["session_id"], tool_input["new_evidence"], tool_input["adjusted_probs"])
        elif name == "get_historical_context":
            result = {"context": get_historical_context(tool_input["decade"])}
        else:
            result = {"error": f"Unknown tool: {name}"}

        tool_results.append({
            "type": "tool_result",
            "tool_use_id": tool_block.id,
            "content": json.dumps(result)
        })

    messages.append({"role": "user", "content": tool_results})
    return _process_claude_turn(session_id, messages)


def start_agent_session(image_base64: str, media_type: str, initial_probs: dict, session_id: str = None):
    if session_id is None:
        session_id = str(uuid.uuid4())

    state = get_or_create_session(session_id)
    state['probs'] = initial_probs
    state['confidence'] = max(initial_probs.values())

    system_prompt = SYSTEM_PROMPT_TEMPLATE.format(initial_probs=json.dumps(initial_probs), session_id=session_id)

    messages = [
        {
            "role": "user",
            "content": [
                {
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": media_type,
                        "data": image_base64
                    }
                },
                {"type": "text", "text": system_prompt}
            ]
        }
    ]
    state['messages'] = messages

    result = _process_claude_turn(session_id, messages)
    state['messages'] = messages

    state["status"] = "done" if result["type"] == "final" else "awaiting_answer"
    return {
        "session_id": session_id,
        "probs": state["probs"],
        "confidence": state["confidence"],
        **result
    }


def continue_agent_session(session_id: str, user_answer: str, max_turns: int = 5):
    state = get_or_create_session(session_id)
    state['turn_count'] = state.get('turn_count', 0) + 1

    if state['turn_count'] >= max_turns:
        state['status'] = 'done'
        return {
            "session_id": session_id,
            "probs": state["probs"],
            "confidence": state["confidence"],
            "type": "final",
            "text": f"Reached maximum clarification turns. Best estimate: {max(state['probs'], key=state['probs'].get)} "
                    f"with {state['confidence']*100:.1f}% confidence, based on: {'; '.join(state['evidence_notes'])}"
        }

    messages = state['messages']
    pending_id = state.get("pending_tool_use_id")

    messages.append({
        "role": "user",
        "content": [{
            "type": "tool_result",
            "tool_use_id": pending_id,
            "content": json.dumps({"user_answer": user_answer})
        }]
    })

    result = _process_claude_turn(session_id, messages)
    state['messages'] = messages

    state["status"] = "done" if result["type"] == "final" else "awaiting_answer"
    return {
        "session_id": session_id,
        "probs": state["probs"],
        "confidence": state["confidence"],
        **result
    }