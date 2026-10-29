FROM node:22-bookworm-slim@sha256:4b150b48b4116e2a22f2c39cc27025fbf4f153e2078fd3b14d159fdb5c7279da

ARG DRAWIO_VERSION=32.6.1
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium default-jre-headless graphviz fonts-noto-cjk fonts-noto-core \
    xvfb xauth ca-certificates curl \
 && curl -fsSL "https://github.com/jgraph/drawio-desktop/releases/download/v${DRAWIO_VERSION}/drawio-amd64-${DRAWIO_VERSION}.deb" -o /tmp/drawio.deb \
 && apt-get install -y --no-install-recommends /tmp/drawio.deb \
 && rm -rf /var/lib/apt/lists/* /tmp/drawio.deb

WORKDIR /opt/markdown-pdf
RUN curl -fsSL https://cdn.jsdelivr.net/npm/mermaid@11.12.2/dist/mermaid.min.js -o /opt/markdown-pdf/mermaid.min.js
COPY extension/ ./
COPY cli.js dist/cli.js
COPY plantuml.jar plantuml.jar
COPY plantumlstyle.iuml shared/plantumlstyle.iuml
COPY css/ css/
COPY webfonts/ webfonts/
COPY drawio-wrapper /usr/local/bin/drawio-headless
COPY entrypoint.cjs /usr/local/lib/markdown-pdf-entrypoint.cjs
RUN chmod +x /usr/local/bin/drawio-headless && mkdir -p /opt/markdown-pdf/shared/docs
ENV JAVA_TOOL_OPTIONS="-Dplantuml.include.path=/opt/markdown-pdf/shared:/opt/markdown-pdf/shared/docs"
WORKDIR /work
ENTRYPOINT ["node", "/usr/local/lib/markdown-pdf-entrypoint.cjs"]
