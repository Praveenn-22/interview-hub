FROM node:20-slim

# Install trusted CA certificates for verified TLS connections (e.g., TiDB Cloud)
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && update-ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production

WORKDIR /app

# Install production dependencies first for better layer caching
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy application source (sensitive/legacy files excluded via .dockerignore)
COPY . .

# Run as non-root user
RUN chown -R node:node /app
USER node

# Render injects PORT at runtime; server.js reads process.env.PORT (default 3000)
EXPOSE 3000

CMD ["npm", "start"]
