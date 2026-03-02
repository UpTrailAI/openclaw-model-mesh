// config.mjs - OpenClaw ModelMesh configuration

export const CONFIG = {
  PORT: parseInt(process.env.ASH_ROUTER_PORT || '8401', 10),
  OPENROUTER_API_URL: process.env.OPENROUTER_API_URL || 'https://openrouter.ai/api/v1',
  
  // Tier model mappings
  TIER_MODELS: {
    SIMPLE: {
      primary: 'google/gemini-2.0-flash-001',
      fallback: ['anthropic/claude-3-5-haiku-20241022']
    },
    MEDIUM: {
      primary: 'anthropic/claude-sonnet-4-5',
      fallback: ['openai/gpt-4o', 'google/gemini-2.0-flash-001']
    },
    COMPLEX: {
      primary: 'anthropic/claude-opus-4-6',
      fallback: ['anthropic/claude-sonnet-4-5']
    },
    REASONING: {
      primary: 'anthropic/claude-opus-4-6',
      fallback: ['deepseek/deepseek-r1', 'anthropic/claude-sonnet-4-5']
    }
  },

  // Dimension weights (must sum to ~1.0)
  WEIGHTS: {
    tokenCount: 0.12,
    codePresence: 0.15,
    reasoningMarkers: 0.18,
    technicalTerms: 0.10,
    creativeMarkers: 0.08,
    simpleIndicators: 0.12,
    multiStepPatterns: 0.05,
    questionComplexity: 0.04,
    imperativeVerbs: 0.06,
    constraintCount: 0.04,
    outputFormat: 0.03,
    referenceComplexity: 0.02,
    negationComplexity: 0.02,
    domainSpecific: 0.05
  },

  // Keywords for each dimension
  KEYWORDS: {
    codePresence: {
      keywords: ['function', 'class', 'import', 'def', 'SELECT', 'async', 'await', 
                 'const', 'let', 'var', 'return', '```', 'export', 'module', 'package',
                 'component', 'hook', 'useState', 'useEffect', 'props', 'render',
                 'typescript', 'react', 'nextjs', 'next.js', 'express', 'fastify',
                 'trpc', 'graphql', 'prisma', 'drizzle', 'sequelize', 'mongoose',
                 'middleware', 'handler', 'controller', 'repository', 'interface',
                 'type ', 'enum', 'struct', 'impl', 'trait', 'generic',
                 'npm', 'yarn', 'pnpm', 'pip', 'cargo', 'gradle',
                 'debug', 'refactor', 'lint', 'compile', 'transpile', 'bundle',
                 'regex', 'parse', 'serialize', 'callback', 'promise', '.map(', '.filter('],
      low: 1,
      high: 3,
      scores: { none: -0.5, low: 0.5, high: 1.0 }
    },
    reasoningMarkers: {
      keywords: ['prove', 'theorem', 'derive', 'step by step', 'chain of thought', 
                 'formally', 'mathematical', 'proof', 'logically', 'reasoning', 
                 'infer', 'deduce', 'conclude'],
      low: 1,
      high: 2,
      scores: { none: -0.5, low: 0.5, high: 1.0 }
    },
    technicalTerms: {
      keywords: ['algorithm', 'optimize', 'architecture', 'distributed', 'kubernetes',
                 'microservice', 'database', 'infrastructure', 'backend', 'frontend',
                 'api', 'protocol', 'framework', 'scalable', 'high-throughput',
                 'load balancer', 'caching', 'replication', 'failover', 'sharding',
                 'event-driven', 'message queue', 'pub/sub', 'webhook', 'oauth',
                 'authentication', 'authorization', 'encryption', 'ssl', 'tls',
                 'cdn', 'reverse proxy', 'nginx', 'rate limit', 'circuit breaker',
                 'monitoring', 'observability', 'logging', 'tracing', 'metrics',
                 'containeriz', 'orchestrat', 'provisioning', 'terraform', 'ansible',
                 'postgresql', 'redis', 'mongodb', 'elasticsearch', 'kafka',
                 'concurrency', 'thread', 'mutex', 'deadlock', 'race condition',
                 'latency', 'throughput', 'bandwidth', 'horizontal scal'],
      low: 1,
      high: 3,
      scores: { none: -0.3, low: 0.5, high: 1.0 }
    },
    creativeMarkers: {
      keywords: ['story', 'poem', 'compose', 'brainstorm', 'creative', 'imagine',
                 'write a', 'narrate', 'character', 'plot'],
      low: 1,
      high: 2,
      scores: { none: 0.0, low: -0.3, high: -0.7 }
    },
    simpleIndicators: {
      keywords: ['what is', 'define', 'translate', 'hello', 'yes or no', 
                 'capital of', 'how old', 'who is', 'when was', 'where is',
                 'summarize', 'explain briefly'],
      low: 1,
      high: 2,
      scores: { none: 0.0, low: -0.6, high: -1.0 }
    },
    imperativeVerbs: {
      keywords: ['build', 'create', 'implement', 'design', 'develop', 'construct',
                 'generate', 'deploy', 'configure', 'set up', 'establish', 'engineer',
                 'write a', 'refactor', 'migrate', 'integrate', 'scaffold', 'bootstrap',
                 'architect', 'restructure', 'optimize', 'automate', 'provision'],
      low: 1,
      high: 2,
      scores: { none: -0.2, low: 0.4, high: 0.8 }
    },
    constraintCount: {
      keywords: ['must', 'make sure', 'require', 'constraint', 'do not', 
                 'at least', 'at most', 'no more than', 'ensure', 'guarantee'],
      low: 1,
      high: 3,
      scores: { none: -0.2, low: 0.3, high: 0.7 }
    },
    outputFormat: {
      keywords: ['json', 'yaml', 'csv', 'markdown', 'code block', 'table',
                 'xml', 'html', 'format as', 'output in'],
      low: 1,
      high: 2,
      scores: { none: 0.0, low: 0.2, high: 0.5 }
    },
    referenceComplexity: {
      keywords: ['refer to', 'based on', 'according to', 'as mentioned',
                 'previous', 'earlier', 'above', 'following'],
      low: 1,
      high: 2,
      scores: { none: 0.0, low: 0.3, high: 0.6 }
    },
    negationComplexity: {
      keywords: ["don't", 'without', 'never', 'exclude', 'not including', 'except'],
      low: 1,
      high: 2,
      scores: { none: 0.0, low: 0.2, high: 0.5 }
    },
    domainSpecific: {
      keywords: ['api', 'endpoint', 'schema', 'migration', 'deployment', 'pipeline',
                 'ci/cd', 'docker', 'terraform', 'webpack', 'kubernetes', 'aws', 'gcp',
                 'vercel', 'railway', 'heroku', 'cloudflare', 'supabase', 'firebase',
                 'stripe', 'twilio', 'sendgrid', 'elevenlabs', 'openai',
                 'github actions', 'jenkins', 'gitlab', 'bitbucket',
                 'jest', 'vitest', 'cypress', 'playwright', 'testing',
                 'monorepo', 'turborepo', 'nx', 'lerna',
                 'rest', 'grpc', 'websocket', 'sse', 'polling'],
      low: 1,
      high: 3,
      scores: { none: -0.2, low: 0.5, high: 0.9 }
    }
  },

  // Multi-step patterns (regex)
  MULTI_STEP_PATTERNS: [
    /first.*then/i,
    /step \d/i,
    /\d+\.\s/
  ],

  // Tier boundaries (on normalized 0-1 scale)
  // Tuned so: simple Q&A → SIMPLE, code gen → MEDIUM, architecture → COMPLEX
  TIER_BOUNDARIES: {
    SIMPLE: 0.33,
    MEDIUM: 0.425,
    COMPLEX: 0.58
  },

  // Token count thresholds
  TOKEN_THRESHOLDS: {
    SHORT: 50,
    LONG: 500,
    VERY_LONG: 100000
  },

  // Sigmoid confidence parameters
  CONFIDENCE_SIGMOID_K: 8,
  MIN_CONFIDENCE_FOR_TIER: 0.50
};
