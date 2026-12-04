# Pokémon Champions Damage Calculator

A mobile-first web prototype for a Pokémon damage calculator.

## Data flow

1. Japanese input is resolved to canonical English identifiers through PokéAPI's localized `names` fields.
2. The calculator adapter passes canonical identifiers and battle parameters to `@smogon/calc`.
3. Results are presented in Japanese.

## Important compatibility note

`@smogon/calc` implements Pokémon main-series battle generations. This prototype does not claim Pokémon Champions accuracy. Champions-specific rules, stat-point handling, move availability, abilities, items, and mechanics must be validated and adapted before results can be treated as correct.

## Run

Serve this directory over HTTP(S). Open `index.html` in a modern browser. PokéAPI and the calculator library require an internet connection.
