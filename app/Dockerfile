FROM node:22-alpine

WORKDIR /app

# Copy the whole app, including the pre-installed (pure-JS) node_modules.
# We vendor node_modules instead of running `npm install` here so the image
# builds even on machines where the container can't reach registry.npmjs.org.
COPY . .

# Safety net: only install if dependencies somehow aren't present.
RUN [ -d node_modules ] || npm install --omit=dev

EXPOSE 3000

CMD ["node", "server.js"]
