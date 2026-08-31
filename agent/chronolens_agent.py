# agent/chronolens_agent.py
import json
import uuid
import anthropic
from dotenv import load_dotenv

load_dotenv()

client = anthropic.Anthropic()

DECADES = ['1930s', '1940s', '1950s', '1960s', '1970s']

# The underlying CNN classifier is trained on exactly the five decades above and never
# outputs anything else. "1980s+" is a catch-all the *agent* can use once it has visual
# evidence the photo is more recent than the classifier's range, instead of being forced
# to dump that probability onto "1970s". Only Claude ever sets this — /predict never does.
POST_RANGE_LABEL = '1980s+'
ALL_BUCKETS = DECADES + [POST_RANGE_LABEL]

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

    # The frontend chart renders exactly these buckets (five classifier decades + the
    # open-ended "1980s+" catch-all). If Claude proposes a distribution with other/extra
    # keys, keep only the known buckets and renormalize so the UI always has a complete,
    # valid distribution.
    known = {d: float(v) for d, v in adjusted_probs.items() if d in ALL_BUCKETS}
    total = sum(known.values())
    if total > 0:
        normalized = {d: known.get(d, 0.0) / total for d in ALL_BUCKETS}
    else:
        # Nothing usable came back — keep the previous estimate rather than zeroing it out
        # (padding in "1980s+" at 0 if the previous estimate predates this bucket).
        prev = {d: (state['probs'] or {}).get(d, 0.0) for d in ALL_BUCKETS}
        prev_total = sum(prev.values())
        normalized = (
            {d: v / prev_total for d, v in prev.items()} if prev_total > 0
            else {d: 1.0 / len(ALL_BUCKETS) for d in ALL_BUCKETS}
        )

    state['probs'] = normalized
    state['confidence'] = max(normalized.values())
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
        '1970s': "The 1970s featured muted earth-tone color palettes, disco culture, and the energy crisis.",
        '1980s+': "This photograph appears to be from 1980 onward — outside the decades this classifier "
                  "was trained on. Its visual evidence (digital clarity, contemporary fashion, print/paper "
                  "quality, etc.) is why the agent moved probability here instead of an earlier decade."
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
        "description": (
            "Update the decade probability distribution based on new evidence. "
            "The classifier's own five trained decades are 1930s, 1940s, 1950s, 1960s, 1970s. There is also "
            "a sixth bucket, \"1980s+\", to use when the photo's real evidence points to something more "
            "recent than the classifier's range — put probability there instead of forcing it onto 1970s. "
            "adjusted_probs must contain exactly these six keys with values that sum to 1."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "session_id": {"type": "string"},
                "new_evidence": {"type": "string"},
                "adjusted_probs": {
                    "type": "object",
                    "description": "Probability for each of the six supported buckets, summing to 1.",
                    "properties": {
                        "1930s": {"type": "number", "minimum": 0, "maximum": 1},
                        "1940s": {"type": "number", "minimum": 0, "maximum": 1},
                        "1950s": {"type": "number", "minimum": 0, "maximum": 1},
                        "1960s": {"type": "number", "minimum": 0, "maximum": 1},
                        "1970s": {"type": "number", "minimum": 0, "maximum": 1},
                        "1980s+": {
                            "type": "number", "minimum": 0, "maximum": 1,
                            "description": "Catch-all for 1980 or later — anything past the classifier's trained range."
                        }
                    },
                    "required": ["1930s", "1940s", "1950s", "1960s", "1970s", "1980s+"],
                    "additionalProperties": False
                }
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
The underlying image classifier was only trained on five decades: 1930s, 1940s, 1950s, 1960s, 1970s — it
cannot itself recognize anything more recent. You are not bound by that limit, though: you also have a
sixth bucket, "1980s+", a catch-all for "1980 or later". If the visual evidence (digital image quality,
contemporary fashion, modern objects/branding, etc.) points to something more recent than the classifier's
range, put probability into "1980s+" rather than force-fitting it onto 1970s.

The current decade probability distribution is: {initial_probs}. This only reflects the classifier's five
native decades (it never predicts "1980s+" itself) — you already have this, no need to call
get_current_estimate right away; go straight to asking your first clarifying question.

Confidence is low, so ask targeted clarifying questions about SPECIFIC things you actually observe in
THIS photo — clothing, vehicles, objects, setting, print quality — not generic questions.

IMPORTANT: After the user answers, you MUST call update_estimate (with probabilities for all six buckets
above, including "1980s+", summing to 1) BEFORE asking another question.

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
    other_blocks = [b for b in tool_use_blocks if b is not question_block]

    tool_results = []
    for tool_block in other_blocks:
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

    if question_block:
        # Claude can bundle update_estimate together with the clarifying question in the
        # same turn. Every tool_use in that assistant turn still needs a matching
        # tool_result eventually, but they all have to land in ONE user message — so stash
        # the ones we can already answer and merge them in once the person replies
        # (continue_agent_session), instead of sending a second, out-of-turn user message now.
        sessions[session_id]["pending_tool_use_id"] = question_block.id
        sessions[session_id]["pending_extra_tool_results"] = tool_results
        return {"type": "question", "question": question_block.input["question"]}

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
                # Marks the image + instructions as cacheable: this whole session re-sends the
                # growing message history on every turn, so caching this prefix means each
                # follow-up question/answer doesn't re-process the photo from scratch — turns
                # after the first come back noticeably faster.
                {"type": "text", "text": system_prompt, "cache_control": {"type": "ephemeral"}}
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
    extra_tool_results = state.pop("pending_extra_tool_results", [])

    messages.append({
        "role": "user",
        "content": extra_tool_results + [{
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