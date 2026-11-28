# CLAUDE.md

`@greekfi/sdk`: the single source for the chains, tokens, deployments, ABIs and RPCs Greek runs on. protocol `core/`,
market-maker and cadence install it from git by pinned commit; nothing here should be copied into them. Versions and
cross-repo addresses are in `~/_greek/AGENTS.md`.

## Commands

```bash
yarn check          # ABI and registry in sync with deployments/, plus the tests; run before every commit
yarn test           # tests only
yarn check-types
yarn build          # tsup -> dist/ (prepack runs it, so git installs build on the consumer side)
```

## Layout

- `src/chains/<chain>.ts`: hand-curated, one file per v1.3 chain (ethereum, bsc, base, robinhood, hemi): explorer,
  RPCs (Alchemy network slug first, public fallbacks) and every listed token.
- `src/generated/`: never hand-edit. `abi.ts` comes from `scripts/generateAbi.mjs`, `deployments.ts` from
  `scripts/registerDeployment.mjs`.
- `src/data/cbStocks.json`: Coinbase tokenized-stock catalog for Base (`yarn sync:stocks` refreshes it).
- `deployments/`: the state of record. `deterministic-release.json` (Factory, salt, init-code hash), `v1.3.json`
  (templates, deploy blocks), `<chainId>.json`, `mining-inputs.json`. `v2.0.json`, `mining-v2.0.tar.gz` and
  `archive/` are legacy releases.
- `foundry/`: submodule greekfi/contracts pinned to `sourceCommit` in `deployments/mining-inputs.json` (`c7200d4`).
  `git describe` calls it `v2.0-2`, but it is bytecode-identical to tag `1.3` (`1ec4066` changed only NatSpec).
  Advance it only for a new release.
- `scripts/verify-vanity.mjs` (`yarn verify:vanity`), `scripts/create2crunch-owner-bound.patch`: vanity-salt tools.

Only the Alchemy key is secret; apps read it from `ALCHEMY_API_KEY`.

## Release flow

```bash
forge build --skip test --libraries foundry/contracts/OptionUtils.sol:OptionUtils:<optionUtils>
yarn generate:abi                     # src/generated/abi.ts
yarn register <chainId> <name>        # after a broadcast; --all rebuilds every chain
yarn check
```

A new chain also needs `src/chains/<chain>.ts` and an entry in `src/chains/index.ts`; the tests fail until both
agree. Bump `version` in `package.json`, then bump the pinned commit in each consumer.

## Rules and gotchas

- Tokens: match on address, never symbol. List only tokens whose transfers are exact and balance-preserving (no
  fee-on-transfer, rebasing or third-party burn rights).
- Hemi has no Alchemy network; it uses dRPC (`rpc.drpc`, key `DRPC_API_KEY`), per PR #3.

## Vanity mining on vast.ai

The `vastai` CLI is installed and authenticated (a $0 balance with "Can Pay: True" still rents). Recipe that worked
in 2026-07/08: image `nvidia/cuda:12.4.1-devel-ubuntu22.04`, `--ssh --direct`,
`--env '-e NVIDIA_DRIVER_CAPABILITIES=all'`; onstart installs `ocl-icd-opencl-dev`, writes
`/etc/OpenCL/vendors/nvidia.icd` (`libnvidia-opencl.so.1`), installs rustup, builds 0age/create2crunch and runs one
process per GPU. About 4.6 GH/s per RTX 4090.

- Avoid host 109790 (CDI device error, the instance never leaves "created"). Host 81137 (8×4090) worked.
- Pass addresses and hashes without `0x`. A total-zeroes argument of `255` disables that threshold.
- Custom patterns such as leading 9s: only the OpenCL kernel filters, so replace the `LEADING_ZEROES` chain in
  `src/kernels/keccak256.cl` with a byte-wise check and rebuild on the box (the kernel is baked in with
  `include_str!`). Validate on a relaxed 6-nibble pattern first.
- Copy `efficient_addresses.txt` off, then destroy instances promptly (`yes | vastai destroy instance <id>`). Clear
  the local copy before a run with a new target hash.
