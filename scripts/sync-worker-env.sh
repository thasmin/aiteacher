#!/bin/bash

# Sync environment variables from .env.local to workers/llm-queue/.dev.vars

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

env_file=".env.local"
dev_vars="workers/llm-queue/.dev.vars"

if [ ! -f "$env_file" ]; then
    echo "Error: $env_file not found"
    exit 1
fi

# Extract required variables
POSTGRES_URL=$(grep -E "^POSTGRES_URL=" "$env_file" | cut -d '=' -f2-)
OPENAI_API_KEY=$(grep -E "^OPENAI_API_KEY=" "$env_file" | cut -d '=' -f2-)

if [ -z "$POSTGRES_URL" ] || [ -z "$OPENAI_API_KEY" ]; then
    echo "Error: POSTGRES_URL and OPENAI_API_KEY must be set in $env_file"
    exit 1
fi

# Write to .dev.vars
cat > "$dev_vars" << EOF
POSTGRES_URL=$POSTGRES_URL
OPENAI_API_KEY=$OPENAI_API_KEY
EOF

echo "Synced environment variables to $dev_vars"
