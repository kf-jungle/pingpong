# AI worker: interpretation

This folder only handles live voice interpretation during calls. The AI agent and chat translation belong in `backend`.

- Separate orchestration, STT, translation and TTS by responsibility. Split modules as needed. Coordinate changes to shared stage interfaces with affected contributors.
- Normalize model responses and errors within each stage so provider changes stay local where possible.
- Stages report failures and timeouts. Orchestration decides whether to fall back to the original voice.
- Only read Redis. Send status and quality records to the API server's internal API.
- Feed only original microphone tracks to STT. Feeding interpreted audio back in creates an endless loop.
- Fix the language and glossary version when an utterance starts. Changed settings apply from the next utterance.
- Annotate argument and return types on async functions. Set timeouts on model calls and cancel pending work when the room ends.
- Centralize environment settings (currently `interpretation/config.py`) and pass them to stages.
