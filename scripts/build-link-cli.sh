#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
LINK_DIR="${OPENCLAW_LINK_DIR:-$HOME/.local/bin}"
SKIP_INSTALL=0
SKIP_UI_BUILD=0
SKIP_BUILD=0
NO_PATH_PERSIST=0

usage() {
  cat <<'USAGE'
Build OpenClaw from source and link `openclaw` CLI to this checkout.

Usage:
  scripts/build-link-cli.sh [options]

Options:
  --repo-dir <dir>        Source checkout directory (default: current repo root)
  --link-dir <dir>        Directory for openclaw wrapper (default: ~/.local/bin)
  --skip-install          Skip `pnpm install`
  --skip-ui-build         Skip `pnpm ui:build`
  --skip-build            Skip `pnpm build`
  --no-path-persist       Do not append PATH export into ~/.zshrc or ~/.bashrc
  --help, -h              Show this help

Environment:
  OPENCLAW_LINK_DIR       Alternative wrapper directory (same as --link-dir)
USAGE
}

ensure_supported_os() {
  local os_name
  os_name="$(uname -s 2>/dev/null || echo unknown)"
  case "$os_name" in
    Darwin | Linux)
      return 0
      ;;
    *)
      echo "Unsupported OS: ${os_name}. This script supports macOS and Linux only." >&2
      exit 1
      ;;
  esac
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --repo-dir)
      REPO_DIR="$2"
      shift 2
      ;;
    --link-dir)
      LINK_DIR="$2"
      shift 2
      ;;
    --skip-install)
      SKIP_INSTALL=1
      shift
      ;;
    --skip-ui-build)
      SKIP_UI_BUILD=1
      shift
      ;;
    --skip-build)
      SKIP_BUILD=1
      shift
      ;;
    --no-path-persist)
      NO_PATH_PERSIST=1
      shift
      ;;
    --help | -h)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

ensure_supported_os

if [[ ! -d "$REPO_DIR" ]]; then
  echo "Repo dir not found: $REPO_DIR" >&2
  exit 1
fi

if [[ ! -f "$REPO_DIR/package.json" || ! -f "$REPO_DIR/openclaw.mjs" ]]; then
  echo "Not an OpenClaw checkout: $REPO_DIR" >&2
  exit 1
fi

if [[ "$SKIP_INSTALL" != "1" || "$SKIP_BUILD" != "1" || "$SKIP_UI_BUILD" != "1" ]]; then
  if ! command -v pnpm >/dev/null 2>&1; then
    echo "pnpm not found. Install pnpm first." >&2
    exit 1
  fi
fi

if ! command -v node >/dev/null 2>&1; then
  echo "node not found. Install Node.js 22+ first." >&2
  exit 1
fi

echo "[openclaw-link] repo: $REPO_DIR"

action() {
  echo "[openclaw-link] $*"
}

build_path_line() {
  if [[ "$LINK_DIR" == "$HOME/.local/bin" ]]; then
    echo 'export PATH="$HOME/.local/bin:$PATH"'
    return
  fi
  local escaped_link_dir
  escaped_link_dir=${LINK_DIR//\"/\\\"}
  echo "export PATH=\"${escaped_link_dir}:\$PATH\""
}

detect_primary_rc() {
  local shell_name
  local os_name
  shell_name="$(basename "${SHELL:-}")"
  os_name="$(uname -s 2>/dev/null || echo unknown)"
  case "$shell_name" in
    zsh)
      echo "$HOME/.zshrc"
      ;;
    bash)
      echo "$HOME/.bashrc"
      ;;
    *)
      if [[ -f "$HOME/.bashrc" ]]; then
        echo "$HOME/.bashrc"
      elif [[ -f "$HOME/.zshrc" ]]; then
        echo "$HOME/.zshrc"
      elif [[ "$os_name" == "Linux" ]]; then
        echo "$HOME/.bashrc"
      else
        echo "$HOME/.zshrc"
      fi
      ;;
  esac
}

if [[ "$SKIP_INSTALL" != "1" ]]; then
  action "Running pnpm install"
  pnpm -C "$REPO_DIR" install
fi

if [[ "$SKIP_UI_BUILD" != "1" ]]; then
  action "Running pnpm ui:build"
  pnpm -C "$REPO_DIR" ui:build
fi

if [[ "$SKIP_BUILD" != "1" ]]; then
  action "Running pnpm build"
  pnpm -C "$REPO_DIR" build
fi

ENTRY_PATH="$REPO_DIR/dist/entry.js"
if [[ ! -f "$ENTRY_PATH" ]]; then
  echo "Build output missing: $ENTRY_PATH" >&2
  echo "Run: pnpm -C '$REPO_DIR' build" >&2
  exit 1
fi

mkdir -p "$LINK_DIR"
WRAPPER_PATH="$LINK_DIR/openclaw"

escaped_entry_path=${ENTRY_PATH//\"/\\\"}
cat > "$WRAPPER_PATH" <<EOF_WRAPPER
#!/usr/bin/env bash
set -euo pipefail
exec node "${escaped_entry_path}" "\$@"
EOF_WRAPPER
chmod +x "$WRAPPER_PATH"

action "Wrapper linked: $WRAPPER_PATH"

export PATH="$LINK_DIR:$PATH"
hash -r 2>/dev/null || true

if [[ "$NO_PATH_PERSIST" != "1" ]]; then
  path_line="$(build_path_line)"
  primary_rc="$(detect_primary_rc)"

  if [[ ! -f "$primary_rc" ]]; then
    : > "$primary_rc"
    action "Created shell rc file: $primary_rc"
  fi

  if ! grep -Fq "$path_line" "$primary_rc"; then
    echo "$path_line" >> "$primary_rc"
    action "Appended PATH hint to $primary_rc"
  fi

  for rc in "$HOME/.zshrc" "$HOME/.bashrc"; do
    if [[ "$rc" != "$primary_rc" && -f "$rc" ]] && ! grep -Fq "$path_line" "$rc"; then
      echo "$path_line" >> "$rc"
      action "Appended PATH hint to $rc"
    fi
  done
fi

if "$WRAPPER_PATH" --version >/dev/null 2>&1; then
  action "Version check OK"
else
  echo "Wrapper created, but version check failed. Try: $WRAPPER_PATH --version" >&2
  exit 1
fi

resolved="$(command -v openclaw 2>/dev/null || true)"
if [[ -n "$resolved" ]]; then
  action "Current openclaw resolves to: $resolved"
  if [[ "$resolved" != "$WRAPPER_PATH" ]]; then
    echo "[openclaw-link] Warning: another openclaw is ahead in PATH: $resolved" >&2
    action "Use wrapper explicitly: $WRAPPER_PATH"
  fi
fi

action "If current terminal cannot find openclaw, run: export PATH=\"$LINK_DIR:\$PATH\""
action "Done"
