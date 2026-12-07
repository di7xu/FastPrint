# Build stage for Rust Axum server
FROM rust:1-bookworm AS builder

WORKDIR /build

COPY backend/Cargo.toml backend/Cargo.lock ./backend/
COPY backend/src ./backend/src

WORKDIR /build/backend
RUN cargo build --release --bin print_pickup_server

# Minimal runtime image
FROM debian:bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates libssl3 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN mkdir -p /app/data /app/uploads

COPY --from=builder /build/backend/target/release/print_pickup_server /usr/local/bin/print_pickup_server

ENV PORT=8080
EXPOSE 8080

CMD ["print_pickup_server"]
