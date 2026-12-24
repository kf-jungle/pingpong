# AI worker: interpretation

> **Mockup:** the code and configuration in this folder and the tool-specific rules below are not final. When the owner decides, update this file too.

This folder only handles live voice interpretation during calls. The AI agent and chat translation belong in `backend`.

- Keep one file per stage: `interpretation/worker.py` (overall flow), `stt.py`, `translation.py`, `tts.py`.
- (Proposal) Only the flow owner edits `worker.py`. Everyone else edits only their own stage file.
- Each stage converts external model responses and errors into internal types. Swapping a model or API must not require changes in other stages.
- Stages only report failures and timeouts. `worker.py` decides whether to fall back to the original voice.
- Only read Redis. Send status and quality records to the API server's internal API.
- Feed only original microphone tracks to STT. Feeding interpreted audio back in creates an endless loop.
- Fix the language and glossary version when an utterance starts. Changed settings apply from the next utterance.
- Annotate argument and return types on async functions. Set timeouts on model calls and cancel pending work when the room ends.
- Read environment variables only in `interpretation/config.py`.
