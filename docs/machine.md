# Setting up the machine

What `/agent-machine` sets up, and the model providers that ship with the kit. Back to
the [README](../README.md).

## Set up the machine

`/agent-machine` checks the machine and sets up starters: Claude Code on another model
service, on a local model, or on OpenAI models through a ChatGPT subscription. A session
goes roughly like this:

> **You:** `/agent-machine`
>
> **Claude:** I checked the machine and changed nothing. Claude Code, git, skilletor and
> superpowers are in place. Besides Claude, do you
> want to use other model services for your agents: a ChatGPT or Codex subscription, an
> API service like DeepSeek or Kimi, or models on your own hardware?
>
> **You:** I have ChatGPT Plus, a Kimi account, and Ollama runs on my PC.
>
> **Claude:** Then you get three starters. One question for all of them: should they ask
> you before they change files or run commands? I recommend yes. Or they ask too, but you
> can switch the questions off during a session.
>
> **You:** ask
>
> **Claude:** `claude_with_kimi` is in place, but it has no key yet. Please create an
> API key on Kimi's website. Do not paste it here: I am opening a text file for it;
> put the key after the `=`, save, close, and tell me.
>
> **You:** done
>
> **Claude:** Kimi answered. Now ChatGPT: this needs claude-code-proxy, a small program
> by a third party that signs in with your subscription instead of an API key. ...

At the end you get one line per starter:

```
claude_with_kimi       Claude Code on Kimi, asks before each action
claude_with_openai     Claude Code on OpenAI models, through your ChatGPT subscription
claude_with_gemma      Claude Code on the Gemma model on this PC
```

What it can set up:

- The plugins agent teams build on: skilletor (it comes with the kit), superpowers
  (needed for a team, set up after your yes), mattpocock-skills (an optional extra).
- One starter per provider you pick, for example `claude_with_kimi`. Type it in any
  terminal instead of `claude`; it takes the same arguments. Always start Claude Code with
  your starter, also after `/exit` and in another folder: plain `claude` runs without the
  provider. The kit's commands name it whenever they ask for a restart.
- Starters for models on your own machine, or on a model server in your network that
  speaks the Anthropic Messages API.
- On Windows, if you want it, an entry "Configure agents" (named in your language) in your
  own Start menu: a click starts Claude Code with `/agent-setup` in your home folder, or in
  your admin's folder once you have one. No administrator rights are needed. The hand-over
  of `/agent-setup` adds one entry per team that just opens it.
- If you want it, a daily update of Claude Code, its plugins and the skills, at 04:00 or a
  time you pick. It is set up with your system's own scheduler (a systemd user timer on
  Linux, a launchd agent on macOS, the Task Scheduler on Windows), not with Claude Code, so
  it also runs when your login has expired and says so in its log
  (`upgrade.log`, below `~/.getty`). Without a scheduler (Linux without systemd, for example)
  you get the command for a run by hand. Ask in any session to remove it again.

Nothing is installed or changed without your yes. A few things are yours to do: you
paste each API key into a text editor that opens for it, you sign in to ChatGPT in your
browser if you want OpenAI models.

## Providers

Ready-made definitions ship for these:

| Name | What it is | Key variable |
|---|---|---|
| `deepseek` | DeepSeek | `DEEPSEEK_API_KEY` |
| `fireworks` | Fireworks AI | `FIREWORKS_API_KEY` |
| `huggingface` | Hugging Face Inference Providers | `HF_TOKEN` |
| `kimi` | Moonshot AI Kimi | `MOONSHOT_API_KEY` |
| `minimax` | MiniMax (Anthropic-compatible API) | `MINIMAX_API_KEY` |
| `novita` | Novita AI | `NOVITA_API_KEY` |
| `ollama` | Ollama Cloud | `OLLAMA_CLOUD_API_KEY` |
| `openai` | OpenAI through claude-code-proxy (ChatGPT or Codex subscription) | none, you sign in with ChatGPT |
| `openrouter` | OpenRouter (one key, many vendors) | `OPENROUTER_API_KEY` |
| `qwen` | Alibaba Qwen (Coding Plan, international) | `DASHSCOPE_API_KEY` |
| `synthetic` | Synthetic (open models, flat subscription) | `SYNTHETIC_API_KEY` |
| `zai` | Z.ai GLM | `ZAI_API_KEY` |

`deepseek`, `novita`, `openrouter`, `qwen`, `synthetic` and `zai` are set up the way
their providers document it, but have not been tried with the kit yet (no account at
hand); the setup tells you so, and they may still need a change. Reports are welcome.

Each provider needs an account there and an API key, which is usually paid. `openai`
needs a ChatGPT Plus or Pro subscription instead. It goes through claude-code-proxy, a
program made neither by this kit nor by Anthropic or OpenAI; whether signing in that way
fits OpenAI's terms is your decision, and the setup says so before it installs anything.

Your keys stay in your environment or in a private key file that you fill in yourself,
in your own editor. The kit never writes a key and never shows one.

These are examples of one pattern, not the limit. Any service or model server with an
Anthropic-compatible API gets a starter the same way: tell the agent which one you use
(a company gateway, Vercel AI Gateway, LM Studio, llama.cpp, vLLM, ...), and it reads
that service's documentation and creates `claude_with_<name>` for it. Services that
only speak the OpenAI API (Groq, Cerebras, Mistral, Gemini, ...) need a translating
proxy such as LiteLLM or [Knarr](https://github.com/Getty/langertha-knarr) in front;
the agent tells you so.
