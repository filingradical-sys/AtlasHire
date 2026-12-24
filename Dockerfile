FROM node:24-slim

WORKDIR /app

COPY package*.json ./
RUN npm install --legacy-peer-deps --no-audit --no-fund

COPY . .
ENV NODE_ENV=production
RUN npm run build

ENV PORT=7860
EXPOSE 7860

CMD ["npx", "tsx", "server.ts"]
