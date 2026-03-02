// server.mjs - OpenClaw ModelMesh HTTP server

import http from 'http';
import https from 'https';
import { URL } from 'url';
import { classify } from './classifier.mjs';
import { CONFIG } from './config.mjs';

// Stats tracking
const stats = {
  totalRequests: 0,
  perTier: {
    SIMPLE: 0,
    MEDIUM: 0,
    COMPLEX: 0,
    REASONING: 0,
    PASSTHROUGH: 0
  },
  startTime: Date.now()
};

// Get OPENROUTER_API_KEY from env
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;

if (!OPENROUTER_API_KEY) {
  console.error('❌ Error: OPENROUTER_API_KEY environment variable is required');
  console.error('   Set it with: export OPENROUTER_API_KEY=your_key_here');
  process.exit(1);
}

/**
 * Extract the last user message from the messages array
 */
function getLastUserMessage(messages) {
  if (!Array.isArray(messages)) return null;
  
  // Find last message with role "user"
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'user') {
      // Extract text content
      if (typeof messages[i].content === 'string') {
        return messages[i].content;
      } else if (Array.isArray(messages[i].content)) {
        // Handle multi-part content (e.g., with images)
        const textParts = messages[i].content
          .filter(part => part.type === 'text')
          .map(part => part.text);
        return textParts.join(' ');
      }
    }
  }
  
  return null;
}

/**
 * Estimate total token count for the request
 */
function estimateRequestTokens(body) {
  try {
    const text = JSON.stringify(body.messages || []);
    return Math.ceil(text.length / 4);
  } catch {
    return 0;
  }
}

/**
 * Proxy request to OpenRouter
 */
function proxyToOpenRouter(requestBody, selectedModel, isStreaming, res, onError) {
  const url = new URL('/v1/chat/completions', CONFIG.OPENROUTER_API_URL);
  
  // Prepare request body with selected model
  const proxyBody = {
    ...requestBody,
    model: selectedModel
  };
  
  const bodyString = JSON.stringify(proxyBody);
  
  const options = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
      'Content-Length': Buffer.byteLength(bodyString)
    }
  };
  
  const proxyReq = https.request(url, options, (proxyRes) => {
    const statusCode = proxyRes.statusCode;
    
    // Check for errors
    if (statusCode >= 400) {
      // Try fallback on error
      if (onError) {
        let errorBody = '';
        proxyRes.on('data', chunk => errorBody += chunk);
        proxyRes.on('end', () => {
          onError(statusCode, errorBody);
        });
      } else {
        // No fallback handler, just forward the error
        res.writeHead(statusCode, proxyRes.headers);
        proxyRes.pipe(res);
      }
      return;
    }
    
    // Success - forward response
    if (isStreaming) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        ...Object.fromEntries(
          Object.entries(proxyRes.headers).filter(([k]) => 
            !['content-length', 'transfer-encoding'].includes(k.toLowerCase())
          )
        )
      });
      proxyRes.pipe(res);
    } else {
      res.writeHead(statusCode, proxyRes.headers);
      proxyRes.pipe(res);
    }
  });
  
  proxyReq.on('error', (error) => {
    console.error('Proxy request error:', error);
    if (onError) {
      onError(500, error.message);
    } else if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Proxy error', message: error.message }));
    }
  });
  
  proxyReq.write(bodyString);
  proxyReq.end();
}

/**
 * Try fallback models on error
 */
function tryFallback(requestBody, tier, fallbackModels, fallbackIndex, isStreaming, res) {
  if (fallbackIndex >= fallbackModels.length) {
    // All fallbacks exhausted
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ 
      error: 'All models failed', 
      tier,
      attemptedModels: [CONFIG.TIER_MODELS[tier].primary, ...fallbackModels]
    }));
    return;
  }
  
  const fallbackModel = fallbackModels[fallbackIndex];
  console.log(`⚠️  Trying fallback model: ${fallbackModel}`);
  
  proxyToOpenRouter(requestBody, fallbackModel, isStreaming, res, (statusCode, errorBody) => {
    console.error(`❌ Fallback model ${fallbackModel} failed with status ${statusCode}`);
    tryFallback(requestBody, tier, fallbackModels, fallbackIndex + 1, isStreaming, res);
  });
}

/**
 * Handle POST /v1/chat/completions
 */
function handleChatCompletion(body, res) {
  stats.totalRequests++;
  
  const requestModel = body.model;
  const isStreaming = body.stream === true;
  const messages = body.messages || [];
  
  // Check if model is "auto" (requires classification)
  let selectedModel = requestModel;
  let tier = 'PASSTHROUGH';
  let classification = null;
  
  if (requestModel === 'auto') {
    const lastUserMessage = getLastUserMessage(messages);
    
    if (!lastUserMessage) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'No user message found in request' }));
      return;
    }
    
    const estimatedTokens = estimateRequestTokens(body);
    classification = classify(lastUserMessage, estimatedTokens);
    
    tier = classification.tier;
    selectedModel = classification.model;
    
    stats.perTier[tier]++;
  } else {
    stats.perTier.PASSTHROUGH++;
  }
  
  // Log request
  const logEntry = {
    timestamp: new Date().toISOString(),
    tier,
    model: selectedModel,
    confidence: classification?.confidence,
    score: classification?.score,
    isStreaming,
    userPromptLength: getLastUserMessage(messages)?.length || 0
  };
  console.log(JSON.stringify(logEntry));
  
  // Add debugging headers
  const debugHeaders = {
    'X-Ash-Router-Tier': tier,
    'X-Ash-Router-Model': selectedModel
  };
  
  // Proxy to OpenRouter with fallback support
  if (tier !== 'PASSTHROUGH') {
    const fallbackModels = CONFIG.TIER_MODELS[tier].fallback || [];
    
    proxyToOpenRouter(body, selectedModel, isStreaming, res, (statusCode, errorBody) => {
      console.error(`❌ Primary model ${selectedModel} failed with status ${statusCode}`);
      
      if (fallbackModels.length > 0) {
        tryFallback(body, tier, fallbackModels, 0, isStreaming, res);
      } else {
        res.writeHead(statusCode, { 'Content-Type': 'application/json' });
        res.end(errorBody);
      }
    });
  } else {
    // Passthrough without classification
    proxyToOpenRouter(body, selectedModel, isStreaming, res);
  }
}

/**
 * Handle GET /health
 */
function handleHealth(res) {
  const uptime = Math.floor((Date.now() - stats.startTime) / 1000);
  
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({
    status: 'ok',
    uptime,
    requestCount: stats.totalRequests
  }));
}

/**
 * Handle GET /stats
 */
function handleStats(res) {
  const uptime = Math.floor((Date.now() - stats.startTime) / 1000);
  
  // Calculate estimated savings (rough estimate based on tier costs)
  const tierCosts = {
    SIMPLE: 0.1,   // Relative cost
    MEDIUM: 1.0,
    COMPLEX: 3.0,
    REASONING: 3.0
  };
  
  const actualCost = Object.entries(stats.perTier).reduce((sum, [tier, count]) => {
    return sum + (tierCosts[tier] || 1.0) * count;
  }, 0);
  
  const baselineCost = stats.totalRequests * tierCosts.COMPLEX; // All Opus baseline
  const savings = baselineCost > 0 ? ((baselineCost - actualCost) / baselineCost) * 100 : 0;
  
  // Calculate average tier
  const tierValues = { SIMPLE: 1, MEDIUM: 2, COMPLEX: 3, REASONING: 4 };
  const totalTierValue = Object.entries(stats.perTier).reduce((sum, [tier, count]) => {
    return sum + (tierValues[tier] || 0) * count;
  }, 0);
  const classifiedRequests = stats.totalRequests - stats.perTier.PASSTHROUGH;
  const avgTier = classifiedRequests > 0 ? totalTierValue / classifiedRequests : 0;
  
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({
    totalRequests: stats.totalRequests,
    perTier: stats.perTier,
    estimatedSavings: `${Math.round(savings)}%`,
    avgTier: Math.round(avgTier * 100) / 100,
    uptime
  }));
}

/**
 * Handle POST /classify (testing endpoint)
 */
function handleClassify(body, res) {
  const prompt = body.prompt;
  
  if (!prompt) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Missing prompt field' }));
    return;
  }
  
  const estimatedTokens = Math.ceil(prompt.length / 4);
  const result = classify(prompt, estimatedTokens);
  
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(result, null, 2));
}

/**
 * Main request handler
 */
function handleRequest(req, res) {
  const { method, url } = req;
  
  // CORS not needed (localhost only), but add for completeness
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  
  // GET endpoints
  if (method === 'GET') {
    if (url === '/health') {
      return handleHealth(res);
    } else if (url === '/stats') {
      return handleStats(res);
    } else {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
      return;
    }
  }
  
  // POST endpoints
  if (method === 'POST') {
    let body = '';
    
    req.on('data', chunk => {
      body += chunk.toString();
    });
    
    req.on('end', () => {
      let parsedBody;
      
      try {
        parsedBody = JSON.parse(body);
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
        return;
      }
      
      if (url === '/v1/chat/completions') {
        handleChatCompletion(parsedBody, res);
      } else if (url === '/classify') {
        handleClassify(parsedBody, res);
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Not found' }));
      }
    });
    
    req.on('error', (error) => {
      console.error('Request error:', error);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Request error' }));
      }
    });
    
    return;
  }
  
  // Unsupported method
  res.writeHead(405, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Method not allowed' }));
}

// Create server
const server = http.createServer(handleRequest);

// Graceful shutdown
function shutdown() {
  console.log('\n🛑 Shutting down gracefully...');
  server.close(() => {
    console.log('✅ Server closed');
    process.exit(0);
  });
  
  // Force exit after 5s
  setTimeout(() => {
    console.error('⚠️  Forced shutdown after timeout');
    process.exit(1);
  }, 5000);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Start server
server.listen(CONFIG.PORT, '127.0.0.1', () => {
  console.log(`🚀 OpenClaw ModelMesh running on http://127.0.0.1:${CONFIG.PORT}`);
  console.log(`📊 Endpoints:`);
  console.log(`   POST /v1/chat/completions - Main routing endpoint`);
  console.log(`   GET  /health              - Health check`);
  console.log(`   GET  /stats               - Statistics`);
  console.log(`   POST /classify            - Test classifier (body: { "prompt": "..." })`);
  console.log(`\n💡 Ready to route requests!`);
});
