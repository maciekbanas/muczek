FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv \
    && rm -rf /var/lib/apt/lists/* && python3 -m venv /opt/image-env
COPY requirements.txt ./
RUN /opt/image-env/bin/pip install --no-cache-dir -r requirements.txt
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --chown=node:node server.mjs publisher.mjs image_assets.py ./
COPY --chown=node:node public ./public
USER node
ENV NODE_ENV=production
ENV PYTHON_BIN=/opt/image-env/bin/python
ENV PORT=3000
EXPOSE 3000
CMD ["node", "server.mjs"]
