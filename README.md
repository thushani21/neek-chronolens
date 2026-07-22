# neek-chronolens
Multimodal AI agent that dates and contextualises undated historical 
photographs through visual analysis and conversational reasoning.

## Team
Team NEEK
Nithursiga Ramesh 
Srishankar Sumatharan 
Thushani Vasanthan 

## Tech Stack
- Vision model: EfficientNet-B3 (trained in Google Colab)
- Explainability: GradCAM
- Agent layer: [Claude / GPT-4o] with tool-calling
- Backend: FastAPI
- Frontend: React

## AI Agent Workflow
- The core of ChronoLens is not a single classification call — it's a reasoning loop that decides how to handle its own uncertainty.

Upload photo
    ↓
EfficientNet-B3 → decade probability distribution
    ↓
Confidence check
    ├── High confidence → GradCAM highlights evidence regions → plain-English explanation → done
    └── Low confidence  → LLM agent activates
                              ↓
                          Agent asks clarifying question (region / photo type / visible text)
                              ↓
                          User responds
                              ↓
                          Agent updates estimate with new evidence
                              ↓
                          Agent re-explains and checks confidence again
                              ↓
                          Final output: decade + confidence + full evidence summary