FROM node:22-bookworm-slim
WORKDIR /app
COPY app ./app
USER node
ENV PORT=8080
EXPOSE 8080
CMD ["node", "app/server.mjs"]
