# Ash Router Examples

## Quick Start

```bash
# 1. Set your API key
export OPENROUTER_API_KEY="your_key_here"

# 2. Start the router
npm start

# 3. In another terminal, test it
curl -X POST http://localhost:8401/classify \
  -H "Content-Type: application/json" \
  -d '{"prompt": "What is the capital of France?"}'
```

## Example Classifications

### Simple Query → SIMPLE tier (Gemini Flash)
```bash
curl -X POST http://localhost:8401/classify \
  -H "Content-Type: application/json" \
  -d '{"prompt": "Define photosynthesis"}'

# Response: tier: SIMPLE, model: google/gemini-2.0-flash-001
```

### Code Task → MEDIUM tier (Claude Sonnet)
```bash
curl -X POST http://localhost:8401/classify \
  -H "Content-Type: application/json" \
  -d '{"prompt": "Write a function to merge two sorted arrays in Python"}'

# Response: tier: MEDIUM, model: anthropic/claude-sonnet-4-5
```

### Architecture Design → COMPLEX tier (Claude Opus)
```bash
curl -X POST http://localhost:8401/classify \
  -H "Content-Type: application/json" \
  -d '{"prompt": "Design a distributed microservices architecture with event sourcing, CQRS, and kubernetes deployment pipeline"}'

# Response: tier: COMPLEX, model: anthropic/claude-opus-4-6
```

### Mathematical Proof → REASONING tier (Claude Opus)
```bash
curl -X POST http://localhost:8401/classify \
  -H "Content-Type: application/json" \
  -d '{"prompt": "Prove that there are infinitely many prime numbers using proof by contradiction"}'

# Response: tier: REASONING, model: anthropic/claude-opus-4-6
```

## Chat Completion Examples

### With Auto-Routing (model: "auto")
```bash
curl -X POST http://localhost:8401/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "auto",
    "messages": [
      {"role": "user", "content": "What is 2+2?"}
    ],
    "stream": false
  }'
```

### With Streaming
```bash
curl -X POST http://localhost:8401/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "auto",
    "messages": [
      {"role": "user", "content": "Write a haiku about programming"}
    ],
    "stream": true
  }'
```

### Passthrough Mode (specific model)
```bash
curl -X POST http://localhost:8401/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "anthropic/claude-sonnet-4-5",
    "messages": [
      {"role": "user", "content": "Hello!"}
    ],
    "stream": false
  }'
```

## OpenClaw Configuration

### Option 1: Environment Variables
```bash
export OPENAI_API_BASE="http://localhost:8401/v1"
export OPENAI_MODEL="auto"
```

### Option 2: OpenClaw Config File
Edit your OpenClaw config (location varies):

```yaml
llm:
  provider: openai
  baseUrl: http://localhost:8401/v1
  model: auto
  apiKey: dummy  # Not used, but may be required by OpenClaw
```

### Option 3: Per-Request (if supported)
```javascript
// In OpenClaw agent code
const response = await llm.chat({
  model: "auto",
  messages: [...]
});
```

## Monitoring

### Check Health
```bash
curl http://localhost:8401/health
```

### View Statistics
```bash
# Watch stats in real-time
watch -n 1 'curl -s http://localhost:8401/stats | python3 -m json.tool'
```

### Follow Request Logs
```bash
# Logs are JSON to stdout
npm start | jq .
```

Example log output:
```json
{
  "timestamp": "2026-03-02T14:42:00.000Z",
  "tier": "MEDIUM",
  "model": "anthropic/claude-sonnet-4-5",
  "confidence": 0.85,
  "score": 0.42,
  "isStreaming": false,
  "userPromptLength": 67
}
```

## Testing Fallbacks

To test fallback behavior, you can temporarily set an invalid API key and observe the router trying backup models:

```bash
# This will fail and show fallback attempts in logs
OPENROUTER_API_KEY=invalid npm start
```

## Performance Testing

### Simple Load Test
```bash
# Requires 'hey' or similar tool
hey -n 100 -c 10 -m POST \
  -H "Content-Type: application/json" \
  -d '{"model":"auto","messages":[{"role":"user","content":"test"}]}' \
  http://localhost:8401/v1/chat/completions
```

### Classification Speed
```bash
# Measure classifier performance
time for i in {1..1000}; do
  curl -s -X POST http://localhost:8401/classify \
    -H "Content-Type: application/json" \
    -d '{"prompt": "test"}' > /dev/null
done
```

## Custom Model Tiers

Edit `src/config.mjs` to customize tier mappings:

```javascript
TIER_MODELS: {
  SIMPLE: {
    primary: 'google/gemini-2.0-flash-001',
    fallback: ['anthropic/claude-3-5-haiku-20241022']
  },
  MEDIUM: {
    primary: 'openai/gpt-4o',  // Changed to GPT-4o
    fallback: ['anthropic/claude-sonnet-4-5']
  },
  // ...
}
```

## Debugging Classification

To understand why a prompt was classified a certain way:

```bash
# Use /classify endpoint to see detailed scoring
curl -X POST http://localhost:8401/classify \
  -H "Content-Type: application/json" \
  -d '{"prompt": "Your prompt here"}' | python3 -m json.tool

# Look at the signals.scores object to see which dimensions contributed most
```

Example detailed response:
```json
{
  "tier": "COMPLEX",
  "confidence": 0.87,
  "score": 0.52,
  "signals": {
    "tokenCount": 142,
    "estimatedTokens": 142,
    "scores": {
      "tokenCount": 0.098,
      "codePresence": 0.150,      // High - lots of code keywords
      "reasoningMarkers": -0.090,
      "technicalTerms": 0.080,    // High - technical language
      "imperativeVerbs": 0.048,   // High - "build", "create"
      ...
    }
  }
}
```

## Production Deployment

For production use:

1. **Use a process manager:**
   ```bash
   # With PM2
   pm2 start src/server.mjs --name ash-router
   
   # With systemd
   sudo systemctl enable ash-router
   sudo systemctl start ash-router
   ```

2. **Enable logging:**
   ```bash
   npm start 2>&1 | tee -a logs/ash-router.log
   ```

3. **Monitor stats:**
   Set up a cron job or monitoring tool to hit `/stats` regularly

4. **Secure it:**
   - Keep on localhost only (no external access)
   - Or add authentication if exposing externally
   - Rotate API keys regularly

---

**Need help?** Check the main README.md or open an issue.
