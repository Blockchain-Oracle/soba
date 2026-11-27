# README diagrams

The README pictures come from `readme-system.mmd` (the system) and `readme-read-write.mmd` (one alert, read back, sent, reported). Edit the Mermaid source, then render light and dark PNGs into `.github/assets/` at 2× with Mermaid CLI. The theme files use Sōba's colours: lens green `#7dffb4` and mint ink `#e3f1e9` on near-black glass, deep green on a pale page in light.

```sh
mmdc -i .github/diagrams/readme-system.mmd -o .github/assets/system-light.png -c .github/diagrams/mermaid-light.json -b '#f2f6f4' -s 2
mmdc -i .github/diagrams/readme-system.mmd -o .github/assets/system-dark.png -c .github/diagrams/mermaid-dark.json -b '#0b100f' -s 2
mmdc -i .github/diagrams/readme-read-write.mmd -o .github/assets/read-write-light.png -c .github/diagrams/mermaid-light.json -b '#f2f6f4' -s 2
mmdc -i .github/diagrams/readme-read-write.mmd -o .github/assets/read-write-dark.png -c .github/diagrams/mermaid-dark.json -b '#0b100f' -s 2
```

Mermaid CLI needs a local Chromium. Where Puppeteer cannot find one, pass `-p` with a Puppeteer config whose `executablePath` is your Chrome.
