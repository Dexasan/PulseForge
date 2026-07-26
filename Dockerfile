FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY public ./public
EXPOSE 4100
USER node
CMD ["node", "--experimental-strip-types", "src/server.ts"]
