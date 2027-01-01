FROM golang:1.27-alpine AS login-checks
WORKDIR /login-src
COPY deploy/login/ ./
RUN go test ./... && CGO_ENABLED=0 go build -o /login .

FROM mcr.microsoft.com/playwright:v1.66.1-noble AS checks
RUN apt-get update && apt-get install -y --no-install-recommends python3 nginx curl openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /work
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run format-check && npm test
COPY --from=login-checks /login /usr/local/bin/stories-login
USER pwuser
RUN LOGIN_BIN=/usr/local/bin/stories-login BROWSER_CHECK=deploy/login-browser.mjs bash deploy/test-reader.sh

FROM node:26.14.0-alpine3.23 AS web
WORKDIR /work
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY src src
COPY public public
COPY index.html vocabulary.js reader.js editions.js passphrase.js vite.config.js ./
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:26.14.0-alpine3.23
RUN apk add --no-cache python3 openssh-client && mkdir /data /published /views && chown node:node /data /published /views
WORKDIR /app
COPY --from=web /work/dist dist
COPY --from=web /work/node_modules node_modules
COPY package.json vocabulary.js database.js schema.sql feedback.js metrics.js server.js passphrase.js access.js editions.js reader.js publish.js ai.js translations.js shelf.js actions.js ./
COPY deploy/receive.py deploy/
ENV VIEWS_FILE=/views/counts.sqlite DATA_DIR=/data PUBLIC_DIR=/published CONTAINER=1
USER node
CMD ["node","server.js"]
