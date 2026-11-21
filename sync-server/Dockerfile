FROM rust:1.88-bookworm AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY migrations ./migrations
COPY src ./src
RUN cargo build --release --locked

FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --create-home virex
COPY --from=build /app/target/release/virex-sync-server /usr/local/bin/virex-sync-server
USER virex
EXPOSE 3030
ENTRYPOINT ["/usr/local/bin/virex-sync-server"]
