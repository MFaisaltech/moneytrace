# AidTrace (Transparent Charitable Donation Tracking)

A smart contract protocol for real-time fund accountability in charitable giving. Campaigns support up to three approved reviewers designated at creation, requiring at least two reviewer approvals per allocation—and either meeting the funding goal or passing the deadline—before funds can be disbursed.

## Quick Start

1. Start the [Ethereum Local Testing Starter Pack](https://github.com/Consensix-Labs/Ethereum-Local-Testing-Starter-Pack):

```bash
cd /path/to/Ethereum-Local-Testing-Starter-Pack
./eth.sh start
```

2. Run the demonstration:

```bash
cp .env.example .env
./run_demo.sh
```

## Repository Structure
```
transparent-charitable-donations/
|-- README.md
|-- .env.example                       # Environment configuration template
|-- run_demo.sh                        # End-to-end demo script
|-- contracts/
|   `-- DonationTracker.sol            # Solidity contract (0.8.28)
`-- demo/
    |-- lib.sh                         # Shared helper functions
    `-- sample_data.json               # Pre-computed hashes for demo
```

## License

MIT

---

*Consensix Labs -- 2026*
