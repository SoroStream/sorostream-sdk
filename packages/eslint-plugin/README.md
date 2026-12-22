# @sorostream/eslint-plugin

ESLint rules that catch common `@sorostream/sdk` misuse at development time. Works with ESLint v8 (eslintrc) and v9 (flat config).

## Installation

```bash
npm install --save-dev @sorostream/eslint-plugin eslint
```

## Usage

### ESLint v9 (flat config)

```js
// eslint.config.js
import sorostream from "@sorostream/eslint-plugin";

export default [
  sorostream.configs["flat/recommended"],
];
```

### ESLint v8 (eslintrc)

```json
{
  "plugins": ["@sorostream"],
  "extends": ["plugin:@sorostream/recommended"]
}
```

Both forms enable every non-deprecated rule below: `no-secret-key-exposure` as an error and the rest as warnings. The deprecated `no-withdraw-without-claimable-check` rule is left out of the recommended presets. To configure rules individually:

```js
// eslint.config.js
import sorostream from "@sorostream/eslint-plugin";

export default [
  {
    plugins: { "@sorostream": sorostream },
    rules: {
      "@sorostream/require-claimable-before-withdraw": "error",
      "@sorostream/await-async-sdk-methods": "error",
      "@sorostream/no-hardcoded-contract-id": "warn",
    },
  },
];
```

## Rules

### `require-claimable-before-withdraw`

**Fixable.** Warns when `withdraw` is called without a preceding `getClaimable` call in the same function scope. Calling `withdraw` blind risks a wasteful zero-amount transaction.

> **Note:** `no-withdraw-without-claimable-check` is a deprecated alias without auto-fix; prefer `require-claimable-before-withdraw`.

```js
// ❌ Incorrect
async function claim(client, streamId) {
  await client.withdraw(streamId);
}

// ✅ Correct
async function claim(client, streamId) {
  const claimable = await client.getClaimable(streamId);
  if (claimable > 0n) {
    await client.withdraw(streamId);
  }
}
```

Scope is tracked per function: a `getClaimable` call in an outer function does **not** satisfy a `withdraw` call inside a nested function (including arrow callbacks), because each nested function starts with its own unchecked scope.

```js
// ❌ Reported — the check lives in the outer function, not the arrow
async function claim(client, streamId) {
  await client.getClaimable(streamId);
  const run = async () => client.withdraw(streamId);
  await run();
}
```

### `no-withdraw-without-claimable-check`

**Deprecated:** use [`require-claimable-before-withdraw`](#require-claimable-before-withdraw) instead, which performs the same check and adds an auto-fix. This rule is not part of the recommended presets.

Warns when `withdraw` is called without a preceding `getClaimable` call in the same function scope.

```js
// ❌ Incorrect
async function claim(client, streamId) {
  await client.withdraw(streamId);
}

// ✅ Correct
async function claim(client, streamId) {
  const claimable = await client.getClaimable(streamId);
  if (claimable > 0n) {
    await client.withdraw(streamId);
  }
}
```

### `await-async-sdk-methods`

Warns when a known SDK async method (`createStream`, `withdraw`, `getStream`, `getClaimable`, `batchWithdraw`, etc.) is called as a bare statement without `await` — an unhandled rejection risk.

```js
// ❌ Incorrect
client.withdraw(streamId);

// ✅ Correct
await client.withdraw(streamId);
```

Configure a custom method list (replaces the default):

```js
{
  "@sorostream/await-async-sdk-methods": ["warn", { "methods": ["withdraw", "createStream"] }]
}
```

### `no-hardcoded-contract-id`

Warns when a string literal matches the shape of a Stellar/Soroban contract ID (`C` + 55 base32 characters), since contract IDs differ per network/deployment and should come from configuration.

```js
// ❌ Incorrect
const client = new SoroStreamClient({
  contractId: "CAVTXNC2WCHINDNP4VBLSOQA2667VE3RPQZNGD5TFI4U2QSHTVAC667T",
});

// ✅ Correct
const client = new SoroStreamClient({
  contractId: process.env.SOROSTREAM_CONTRACT_ID,
});
```

### `no-secret-key-exposure`

Errors when a string literal matches the shape of a Stellar secret key (`S` + 55 base32 characters). Secret keys must never be committed to source; load them from a secure key store or environment variable, and wrap anything you log with `redactSecretKey()`.

```js
// ❌ Incorrect
const keypair = Keypair.fromSecret("SEXAMPLEEXAMPLEEXAMPLEEXAMPLEEXAMPLEEXAMPLEEXAMPLESECRET");

// ✅ Correct
const keypair = Keypair.fromSecret(process.env.STELLAR_SECRET);
```

### `no-magic-flow-rate`

Warns when numeric literals are used for flowRate values instead of using the SDK's `toStroops()` or `ratePerSecond()` utilities. Hardcoded numeric flow rates are unreadable and error-prone.

```js
// ❌ Incorrect
await client.updateFlowRate({ streamId: "123", newFlowRate: 1000000 });

// ❌ Incorrect
const params = { streamId: "123", flowRate: 1000000 };
await client.updateFlowRate(params);

// ✅ Correct
await client.updateFlowRate({ 
  streamId: "123", 
  newFlowRate: toStroops("100") 
});

// ✅ Correct
await client.updateFlowRate({ 
  streamId: "123", 
  newFlowRate: ratePerSecond(toStroops("10"), "day") 
});

// ✅ Correct (using a variable)
const rate = calculateFlowRate(toStroops("100"), 3600);
await client.updateFlowRate({ streamId: "123", newFlowRate: rate });
```

### `no-secret-key-exposure`

Disallows hardcoded Stellar secret keys (`S` + 55 base32 characters) in source files.

```js
// ❌ Incorrect
const secret = "SBGWSG6BTNCKCOB3DIFBGCVMUPQFYPA2G4O34RMTB343OYPXU5DJDVMN";

// ✅ Correct
const secret = process.env.STELLAR_SECRET_KEY;
```

### `no-withdraw-without-claimable-check`

Deprecated legacy rule without auto-fix that disallows calling `withdraw` without a preceding `getClaimable` check in the same scope. Prefer `require-claimable-before-withdraw`.

```js
// ❌ Incorrect
async function claim(client, streamId) {
  await client.withdraw(streamId);
}

// ✅ Correct
async function claim(client, streamId) {
  const claimable = await client.getClaimable(streamId);
  if (claimable > 0n) {
    await client.withdraw(streamId);
  }
}
```
