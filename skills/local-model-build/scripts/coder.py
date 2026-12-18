"""One-shot MLX worker. Run only through inference.worker in the offline uv environment."""

import json
import os
import sys
from pathlib import Path

os.environ["HF_HUB_OFFLINE"] = "1"

import mlx.core as mx
from mlx_lm import load
from mlx_lm.generate import generate_step

system, prompt, limit = json.load(sys.stdin)
path = Path.home() / ".lmstudio/models/lmstudio-community/Qwen3-Coder-Next-MLX-4bit"
size = sum(p.stat().st_size for p in path.glob("*.safetensors"))
device = mx.device_info()
if (
    not size
    or size + 18 * 1024**3 > device["memory_size"]
    or size + 3 * 1024**3 > device["max_recommended_working_set_size"]
):
    raise RuntimeError("Local Coder Next weights missing or insufficient memory")
mx.set_cache_limit(256 * 1024**2)
mx.set_memory_limit(size + 3 * 1024**3)
model, tok = load(str(path), lazy=True, trust_remote_code=False)
ids = tok.apply_chat_template(
    [dict(role="system", content=system), dict(role="user", content=prompt)],
    tokenize=True,
    add_generation_prompt=True,
    enable_thinking=False,
)
if len(ids) + limit > 24576:
    raise ValueError("Reduce prompt length")
answer = []
for n, (token, _) in enumerate(
    generate_step(mx.array(ids), model, max_tokens=limit, prefill_step_size=256), 1
):
    if token in tok.eos_token_ids:
        break
    answer.append(token)
print(
    json.dumps([tok.decode(answer), dict(input_tokens=len(ids), total_output_tokens=n)])
)
