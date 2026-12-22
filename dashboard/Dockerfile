# One image for the app and the worker. The worker needs the Payload CLI, so this keeps
# node_modules and src instead of using Next's standalone output.
FROM node:26-alpine
WORKDIR /app
RUN npm install -g pnpm@12.26.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build && chown -R node:node .next

ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["sh", "-c", "pnpm payload migrate && exec pnpm start"]
