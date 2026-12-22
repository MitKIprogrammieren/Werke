# Schnittwerk-Server (Cutaway-Nachbau). Bau-Kontext = dieser Ordner (Werke/schnittwerk).
# Der Mesh2STEP-Kern (core, frei) liegt im privaten Repo mesh2step und wird beim Bauen geholt:
#   github_token  Bau-Geheimnis mit dem Zugriff auf das private Repo (aus GITHUB_TOKEN in der .env des
#                 Stacks). Als Geheimnis eingebunden, damit es weder im Bau-Protokoll noch im Image landet.
#   M2S_STAND     Zweig oder Commit von mesh2step (ändern = Kern neu holen)
FROM rust:1-bookworm AS bau
ARG M2S_STAND=main
WORKDIR /src
RUN --mount=type=secret,id=github_token \
    test -s /run/secrets/github_token || { echo "Bau-Geheimnis github_token fehlt (Zugriff auf das private Repo mesh2step)"; exit 1; }; \
    git -c credential.helper='!f() { echo username=x-access-token; echo "password=$(cat /run/secrets/github_token)"; }; f' \
        clone --quiet https://github.com/MitKIprogrammieren/mesh2step.git mesh2step \
 && git -C mesh2step checkout --quiet "$M2S_STAND" \
 && echo "Mesh2STEP-Kern: $(git -C mesh2step rev-parse --short HEAD)" \
 && rm -rf mesh2step/.git
COPY Cargo.toml Cargo.lock schnittwerk/
COPY src schnittwerk/src
COPY web schnittwerk/web
COPY fusion-addin schnittwerk/fusion-addin
RUN cd schnittwerk && cargo build --release --locked && strip target/release/schnittwerk

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
COPY --from=bau /src/schnittwerk/target/release/schnittwerk /usr/local/bin/schnittwerk
ENV PORT=8095 TZ=Europe/Berlin
EXPOSE 8095
HEALTHCHECK --interval=60s --timeout=5s CMD curl -fs http://127.0.0.1:8095/gesund || exit 1
CMD ["schnittwerk"]
