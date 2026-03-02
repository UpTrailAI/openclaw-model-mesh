# OpenClaw ModelMesh

**The intelligent LLM router for [OpenClaw](https://github.com/openclaw/openclaw)** — automatically routes every prompt to the best model for the job.

No crypto. No accounts. Just your API keys.

```
You → OpenClaw → ModelMesh → Best Model → Response
                    │
           14-dimension classifier
              <1ms, zero cost
                    │
         ┌──────────┼──────────┐──────────┐
      SIMPLE      MEDIUM    COMPLEX    REASONING
    Gemini Flash  Sonnet     Opus       Opus
    $0.10/M      $3/M      $15/M      $15/M
```

## Why?

You're paying $15-75/M tokens for Claude Opus on every message — even "what time is it?". ModelMesh classifies each prompt and routes to the cheapest model that can handle it. Simple questions go to Gemini Flash ($0.10/M). Only complex tasks hit Opus.

**Result: 60-80% cost reduction** with zero quality loss on tasks that matter.

## Quick Start

```bash
# 1. Clone
git clone https://github.com/UpTrailAI/openclaw-model-mesh.git
cd openclaw-model-mesh

# 2. Configure
cp .env.example .env
# Edit .env → add your OpenRouter API key

# 3. Run
node src/server.mjs

# 4. Test the classifier
curl -s http://localhost:8401/classify \
  -H "Content-Type: application/json" \
  -d '{"prompt": "What is the capital of France?"}' | jq
```

## How It Works

### 14-Dimension Weighted Scorer

Every prompt is scored across 14 dimensions in <1ms with zero API calls:

| Dimension | Weight | What it detects |
|-----------|--------|----------------|
| Token count | 0.12 | Short vs long prompts |
| Code presence | 0.15 | `function`, `class`, `import`, code blocks |
| Reasoning markers | 0.18 | `prove`, `theorem`, `step by step` |
| Technical terms | 0.10 | `algorithm`, `architecture`, `kubernetes` |
| Creative markers | 0.08 | `story`, `poem`, `brainstorm` |
| Simple indicators | 0.12 | `what is`, `define`, `who is` (negative score) |
| Multi-step patterns | 0.05 | `first...then`, `step 1`, numbered lists |
| Question complexity | 0.04 | Multiple question marks |
| Imperative verbs | 0.06 | `build`, `create`, `implement` |
| Constraint count | 0.04 | `must`, `ensure`, `at least` |
| Output format | 0.03 | `json`, `yaml`, `markdown` |
| Reference complexity | 0.02 | `based on`, `as mentioned` |
| Negation complexity | 0.02 | `don't`, `without`, `except` |
| Domain specific | 0.05 | `api`, `docker`, `ci/cd` |

### Tier Classification

| Tier | Score Range | Model | Cost/M | Use Case |
|------|-------------|-------|--------|----------|
| **SIMPLE** | < 0.33 | Gemini 2.0 Flash | $0.10 in / $0.40 out | Quick Q&A, lookups, translations |
| **MEDIUM** | 0.33 – 0.425 | Claude Sonnet 4.5 | $3 in / $15 out | Code gen, planning, analysis |
| **COMPLEX** | 0.425 – 0.58 | Claude Opus 4.6 | $15 in / $75 out | Architecture, multi-file code |
| **REASONING** | ≥ 0.58 or 2+ markers | Claude Opus 4.6 | $15 in / $75 out | Math proofs, formal logic |

**Overrides:**
- 2+ reasoning keywords → always REASONING (regardless of score)
- \>100K token context → always COMPLEX
- Low confidence (< 0.50) → defaults to MEDIUM (safe fallback)

### Fallback Chains

If the primary model fails, ModelMesh automatically tries fallbacks:

| Tier | Primary → Fallback 1 → Fallback 2 |
|------|-----------------------------------|
| SIMPLE | Gemini Flash → Haiku |
| MEDIUM | Sonnet → GPT-4o → Gemini Flash |
| COMPLEX | Opus → Sonnet |
| REASONING | Opus → DeepSeek R1 → Sonnet |

## OpenClaw Integration

Add ModelMesh as a custom provider in your `openclaw.json`:

```json
{
  "models": {
    "providers": {
      "modelmesh": {
        "baseUrl": "http://127.0.0.1:8401/v1",
        "api": "openai-completions",
        "models": [
          {
            "id": "auto",
            "name": "ModelMesh Auto Router",
            "input": ["text", "image"],
            "contextWindow": 200000,
            "maxTokens": 8192
          }
        ]
      }
    }
  },
  "agents": {
    "defaults": {
      "model": {
        "primary": "modelmesh/auto",
        "fallbacks": ["anthropic/claude-sonnet-4-5"]
      }
    }
  }
}
```

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/v1/chat/completions` | Main routing endpoint (OpenAI-compatible) |
| `POST` | `/classify` | Test classifier without making API call |
| `GET` | `/health` | Health check |
| `GET` | `/stats` | Usage statistics and savings |

### Example: Test Classification

```bash
curl -s http://localhost:8401/classify \
  -H "Content-Type: application/json" \
  -d '{"prompt": "Build a distributed authentication system with JWT, Redis session store, and rate limiting"}' | jq
```

```json
{
  "tier": "COMPLEX",
  "confidence": 0.78,
  "score": 0.52,
  "model": "anthropic/claude-opus-4-6",
  "signals": { ... }
}
```

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `OPENROUTER_API_KEY` | *(required)* | Your OpenRouter API key |
| `ASH_ROUTER_PORT` | `8401` | Port for the proxy server |
| `OPENROUTER_API_URL` | `https://openrouter.ai/api/v1` | OpenRouter API base URL |

### Customizing Models

Edit `src/config.mjs` → `TIER_MODELS` to change which models handle each tier:

```javascript
TIER_MODELS: {
  SIMPLE: {
    primary: 'google/gemini-2.0-flash-001',
    fallback: ['anthropic/claude-3-5-haiku-20241022']
  },
  MEDIUM: {
    primary: 'anthropic/claude-sonnet-4-5',
    fallback: ['openai/gpt-4o']
  },
  // ...
}
```

### Tuning the Classifier

Adjust tier boundaries in `src/config.mjs` → `TIER_BOUNDARIES`:

```javascript
TIER_BOUNDARIES: {
  SIMPLE: 0.33,   // Below this → SIMPLE
  MEDIUM: 0.425,  // Below this → MEDIUM
  COMPLEX: 0.58   // Below this → COMPLEX, above → REASONING
}
```

## Running as a Service

### macOS (launchd)

```bash
# Create a plist for auto-start
cat > ~/Library/LaunchAgents/com.uptrailai.modelmesh.plist << 'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.uptrailai.modelmesh</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/local/bin/node</string>
    <string>/path/to/openclaw-model-mesh/src/server.mjs</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>OPENROUTER_API_KEY</key>
    <string>your-key-here</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
</dict>
</plist>
EOF

launchctl load ~/Library/LaunchAgents/com.uptrailai.modelmesh.plist
```

### Linux (systemd)

```bash
sudo tee /etc/systemd/system/modelmesh.service << 'EOF'
[Unit]
Description=OpenClaw ModelMesh Router
After=network.target

[Service]
Type=simple
User=$USER
Environment=OPENROUTER_API_KEY=your-key-here
ExecStart=/usr/bin/node /path/to/openclaw-model-mesh/src/server.mjs
Restart=always

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl enable --now modelmesh
```

## Roadmap

- [x] **v1.0** — Text routing (14-dimension classifier, 4 tiers, fallback chains)
- [ ] **v1.1** — Image generation routing (DALL-E 3, Flux, Stable Diffusion, GPT Image)
- [ ] **v1.2** — Vision/image understanding routing (best model per task type)
- [ ] **v1.3** — Code-aware routing (language detection, specialized code models)
- [ ] **v1.4** — Audio routing (transcription + TTS model selection)
- [ ] **v1.5** — Embedding routing (cheapest capable embedding model)
- [ ] **v2.0** — Direct Anthropic passthrough (preserve native extended thinking for COMPLEX/REASONING)
- [ ] **v2.1** — Learning mode (track which models succeed/fail per prompt type)
- [ ] **v2.2** — OpenClaw plugin (native integration, no proxy needed)

## How This Compares

| Feature | ModelMesh | ClawRouter | OpenRouter Auto |
|---------|-----------|------------|-----------------|
| Routing | Local, 14-dim scorer | Local, 14-dim scorer | Cloud, proprietary |
| Payment | Your API keys | USDC crypto wallet | Prepaid balance |
| Setup | `node src/server.mjs` | `curl \| bash` | Account signup |
| Models | 41+ via OpenRouter | 41+ via BlockRun | 200+ |
| Open Source | ✅ MIT | ✅ MIT | ❌ |
| Latency | <1ms | <1ms | ~50ms |
| Cost | Provider rates only | Provider + markup | Provider + markup |

## Contributing

PRs welcome! Especially for:
- New routing dimensions
- Model tier tuning data
- Additional provider backends (direct Anthropic, direct OpenAI)
- Image/audio/vision routing

## License

MIT — do whatever you want with it.

---

Built by [UpTrailAI](https://github.com/UpTrailAI) • Inspired by [ClawRouter](https://github.com/BlockRunAI/ClawRouter)
