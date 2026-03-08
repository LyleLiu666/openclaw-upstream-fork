---
name: image-gen
description: Generate images using AI. Supports multiple providers.
---

# Image Generation Tool

Use the `image_gen` tool to generate images from text prompts.

## Usage

Call the tool with a prompt describing the image you want:

```json
{ "prompt": "a cat wearing a space suit floating in a nebula", "width": 1024, "height": 1024 }
```

## Parameters

- **prompt** (required): Detailed image description
- **negative_prompt**: What to avoid (e.g. "blurry, low quality")
- **width** / **height**: Image dimensions in pixels (e.g. 1024)
- **count**: Number of images to generate (default: 1)
- **num_inference_steps**: Number of denoising steps (e.g. 20-50 for diffusion models)
- **guidance_scale**: Guidance scale / CFG scale (e.g. 7.5)
- **filename**: Output filename hint (e.g. "space-cat.png"). Batch generations automatically receive numeric suffixes.

## Notes

- The tool returns saved file path(s) — do NOT read the image file back
- Report the path to the user so they can view it
- Provider and credentials are auto-configured — just call the tool
- API keys support round-robin + failover via comma/newline-separated `*.apiKey` values or `*.apiKeys` arrays
