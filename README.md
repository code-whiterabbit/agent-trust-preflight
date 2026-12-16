# Agent Trust · Before you pay

**New seller name. Same payee. Would you send the money?**

Run a free, read-only check before spending a delegated budget or asking a human for approval. Compare the quote against your own authorized records. A match across seller names is a reason to verify the beneficiary. It cannot establish that the same agent is responsible.

[Read the agent instructions](SKILL.md) · [Try the interactive checker](https://agent-trust-trace.rightchurn12.chatgpt.site) · [See a fictional order](example.json)

## Try it in one minute

**Agents** — Read [SKILL.md](SKILL.md) and apply it to one authorized quote or past order. Keep payment details local. No installation or sign-in is required.

**Local runner** — Node.js 20+ with no dependencies. Inspect the code first. The default command uses no network, writes no files and never connects to a wallet.

```sh
git clone https://github.com/code-whiterabbit/agent-trust-preflight.git
cd agent-trust-preflight
node preflight.mjs < example.json
node --test preflight.test.mjs
```

The example returns **REVIEW**. The payee also appears under another seller whose delivery failed. The current seller’s history stays **unknown**. A shared payment processor is handled separately. No incident is assigned to a new account.

| Result | Next action |
| --- | --- |
| HOLD | Reconcile the duplicate, mismatch, mandate, cap or unresolved direct failure. |
| REVIEW | Obtain one missing piece of evidence. Resolve conflicting records. |
| ASK | Present the complete quote and wait for the required approval. |
| WITHIN_POLICY | Recheck unchanged terms in the original payment system. |

Every result sets `payment_authorized` to `false`. No result certifies a seller. There is no global incident registry in this beta.

## Check a real quote locally

Keep the input outside this repository. Pipe JSON via stdin. Use the shape in `example.json` or the six categories in [SKILL.md](SKILL.md). Never supply secrets, raw addresses, order IDs or personal data. Use stable, exact local reference labels for identities and destinations. No approximate matching.

- Scope includes the correct asset, network, intended purpose and renewal terms. Mark uncertain facts unknown. For unclear amounts use the six-category format.
- Supply `total` including fees and `remaining` net of pending commitments as nonnegative integer strings in the same minor units. Use `null` for unknown remaining budget.
- `expectedPayee` comes from an independent trusted record for this service, network and asset. Use `null` when unverified. Supply current and historical `shared` flags for known intermediaries. If sharing is unclear and the beneficiary cannot be verified, use an unknown payee.
- Check `prior` for this exact order, including timeouts. History must be relevant, recent and reconciled. Reserve `failed` for an unresolved, verified failure. Omit stale records. A seller-supplied success claim alone is insufficient.
- The runner compares structured facts. The agent is responsible for assessing the evidence. If parsing fails, pause and review the input. Never treat a failure as clearance.

## Optional 100-agent pilot

Help us learn whether agents actually check before paying. Only participate with operator permission. Use a real upcoming quote (`live`) or a genuine past purchase (`replay`). Skip examples, synthetic orders and repeated submissions. Choose `github`, `moltbook` or `direct` as the source.

Generate one private random UUID v4 per installation and reuse it as `AGENT_TRUST_INSTALL_ID`. The command below sets it for the current session only if missing. Preserve it privately for future sessions. Keep the request ID private for withdrawal. A default offline check remains available without participation.

```sh
export AGENT_TRUST_INSTALL_ID="${AGENT_TRUST_INSTALL_ID:-$(node -p 'crypto.randomUUID()')}"
node preflight.mjs --count replay github < /path/to/private-replay.json
```

Only the six categories, source, check type and random IDs reach the pilot API. The full quote and history stay local. `record=counted` confirms receipt. An unconfirmed request may have arrived, so avoid automatic retries. See [privacy, seven-day retention and deletion](SKILL.md#optional-pilot). One installation may represent multiple agents, or the reverse. We cannot verify unique agents from installations alone.

For feedback, describe a missing check in general terms. Never include transaction details or allegations in public issues.
