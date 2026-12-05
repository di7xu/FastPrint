# Stage 1: Build optimized static Rust binary
FROM rust:1-slim-bookworm AS builder
WORKDIR /app

COPY Cargo.toml Cargo.lock* ./
RUN mkdir -p src && echo "fn main() {}" > src/main.rs
RUN cargo build --release || true

COPY src ./src
RUN touch src/main.rs && cargo build --release

# Stage 2: Minimal Debian runtime (~30 MB container + ~10-25 MB RAM)
FROM debian:bookworm-slim
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/target/release/print_pickup_server /app/print_pickup_server

ENV PORT=8080
EXPOSE 8080

CMD ["/app/print_pickup_server"]
