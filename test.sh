#!/bin/bash
# Quick integration test for Ash Router

set -e

echo "🧪 Ash Router Integration Test"
echo "================================"
echo ""

# Check if API key is set
if [ -z "$OPENROUTER_API_KEY" ]; then
  echo "⚠️  OPENROUTER_API_KEY not set - using test key"
  export OPENROUTER_API_KEY="test_key_for_testing"
fi

# Start server in background
echo "🚀 Starting Ash Router..."
node src/server.mjs > /tmp/ash-router-test.log 2>&1 &
SERVER_PID=$!
sleep 2

# Trap to ensure cleanup
cleanup() {
  echo ""
  echo "🧹 Cleaning up..."
  kill $SERVER_PID 2>/dev/null || true
  wait $SERVER_PID 2>/dev/null || true
}
trap cleanup EXIT

echo "✅ Server started (PID: $SERVER_PID)"
echo ""

# Test 1: Health check
echo "Test 1: Health Check"
echo "--------------------"
HEALTH=$(curl -s http://localhost:8401/health)
echo "$HEALTH" | python3 -m json.tool
STATUS=$(echo "$HEALTH" | python3 -c "import sys, json; print(json.load(sys.stdin).get('status', ''))" 2>/dev/null || echo "error")
if [ "$STATUS" = "ok" ]; then
  echo "✅ PASS"
else
  echo "❌ FAIL (status: $STATUS)"
  exit 1
fi
echo ""

# Test 2: Stats endpoint
echo "Test 2: Stats Endpoint"
echo "----------------------"
STATS=$(curl -s http://localhost:8401/stats)
echo "$STATS" | python3 -m json.tool
TOTAL=$(echo "$STATS" | python3 -c "import sys, json; print(json.load(sys.stdin).get('totalRequests', -1))" 2>/dev/null || echo "-1")
if [ "$TOTAL" != "-1" ]; then
  echo "✅ PASS"
else
  echo "❌ FAIL"
  exit 1
fi
echo ""

# Test 3: Classifier - Simple query
echo "Test 3: Classify Simple Query"
echo "------------------------------"
RESULT=$(curl -s -X POST http://localhost:8401/classify \
  -H "Content-Type: application/json" \
  -d '{"prompt": "What is the capital of France?"}')
echo "$RESULT" | python3 -m json.tool
TIER=$(echo "$RESULT" | python3 -c "import sys, json; print(json.load(sys.stdin)['tier'])")
if [ "$TIER" = "SIMPLE" ] || [ "$TIER" = "MEDIUM" ]; then
  echo "✅ PASS (tier: $TIER)"
else
  echo "❌ FAIL (expected SIMPLE or MEDIUM, got: $TIER)"
  exit 1
fi
echo ""

# Test 4: Classifier - Code generation
echo "Test 4: Classify Code Generation"
echo "---------------------------------"
RESULT=$(curl -s -X POST http://localhost:8401/classify \
  -H "Content-Type: application/json" \
  -d '{"prompt": "Write a Python function to implement quicksort"}')
echo "$RESULT" | python3 -m json.tool
TIER=$(echo "$RESULT" | python3 -c "import sys, json; print(json.load(sys.stdin)['tier'])")
if [ "$TIER" = "MEDIUM" ] || [ "$TIER" = "COMPLEX" ]; then
  echo "✅ PASS (tier: $TIER)"
else
  echo "❌ FAIL (expected MEDIUM or COMPLEX, got: $TIER)"
  exit 1
fi
echo ""

# Test 5: Classifier - Reasoning task
echo "Test 5: Classify Reasoning Task"
echo "--------------------------------"
RESULT=$(curl -s -X POST http://localhost:8401/classify \
  -H "Content-Type: application/json" \
  -d '{"prompt": "Prove by induction that the sum of first n natural numbers is n(n+1)/2"}')
echo "$RESULT" | python3 -m json.tool
TIER=$(echo "$RESULT" | python3 -c "import sys, json; print(json.load(sys.stdin)['tier'])")
if [ "$TIER" = "REASONING" ] || [ "$TIER" = "COMPLEX" ]; then
  echo "✅ PASS (tier: $TIER)"
else
  echo "❌ FAIL (expected REASONING or COMPLEX, got: $TIER)"
  exit 1
fi
echo ""

# Test 6: Invalid JSON handling
echo "Test 6: Invalid JSON Handling"
echo "------------------------------"
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST http://localhost:8401/classify \
  -H "Content-Type: application/json" \
  -d 'invalid json')
if [ "$HTTP_CODE" = "400" ]; then
  echo "✅ PASS (returned 400 Bad Request)"
else
  echo "❌ FAIL (expected 400, got: $HTTP_CODE)"
  exit 1
fi
echo ""

# Test 7: 404 handling
echo "Test 7: 404 Handling"
echo "--------------------"
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:8401/nonexistent)
if [ "$HTTP_CODE" = "404" ]; then
  echo "✅ PASS (returned 404 Not Found)"
else
  echo "❌ FAIL (expected 404, got: $HTTP_CODE)"
  exit 1
fi
echo ""

echo "================================"
echo "✨ All tests passed!"
echo "================================"
