# Third-party notices and resource permissions

FluentTube’s [MIT License](LICENSE) applies only to its original code. It grants no additional rights to third-party code, data, media or teaching materials. Preserve the applicable notices with each resource. The [resource inventory](docs/inventory.md) lists file locations, provenance, installed dependencies and outstanding permission checks.

## Bundled offline dictionaries

The following datasets ship in `backend/app/resources/`. IPA and definition lookups run locally. Each directory includes the original data, licence text and a source record with a SHA-256 checksum.

- **[Britfone 3.0.1](https://github.com/JoseLlarena/Britfone)** provides British English pronunciations. Copyright © 2017 Jose Llarena. Retain Britfone’s [own MIT notice](backend/app/resources/britfone/LICENSE.txt). See the [source revision](backend/app/resources/britfone/source.json).
- **[ipa-dict](https://github.com/open-dict-data/ipa-dict), English UK / Received Pronunciation** derives from [leoboiko/ipacards](https://github.com/leoboiko/ipacards). The UK dataset carries [GPL-3.0](backend/app/resources/ipa_dict_uk/LICENSE-GPL-3.0.txt). The separate [MIT notice](backend/app/resources/ipa_dict_uk/LICENSE-MIT.txt) covers the repository utilities. See the [upstream credits](backend/app/resources/ipa_dict_uk/README.md) and [source revision](backend/app/resources/ipa_dict_uk/source.json). Review GPL obligations before distributing the data or a transformed version.
- **[Princeton WordNet 3.0](https://wordnet.princeton.edu/)** provides definitions and examples. Copyright © 2006 Princeton University. Preserve the [WordNet licence, copyright notice and disclaimer](backend/app/resources/wordnet/LICENSE.txt) with copies and modifications. The [source record](backend/app/resources/wordnet/source.json) identifies the original archive. FluentTube parses it locally without an NLTK runtime dependency.

The IPA dictionaries cover 67,333 distinct spellings in the bundled revisions. WordNet covers 147,306 distinct indexed spellings including compounds. Neither resource covers every proper name, inflection or phrase. Sentence guides show the first reading by default and let the learner select alternatives, without inferring which homograph is intended. Stress markers in Britfone and this UK dataset attach to the stressed vowel. IPA is broad dictionary pronunciation, not an analysis of the recording.

WordNet provides English definitions, parts of speech and examples where its entries contain examples. The optional AI tutor supplies separate contextual English explanations; optional Edge TTS supplies online synthetic audio. These optional services are not used to resolve local dictionary entries.

## Spoken examples in the contrast pilot

- [En-uk-a ship.ogg](https://commons.wikimedia.org/wiki/File:En-uk-a_ship.ogg) by Association Shtooka, Judith Franck. Bundled unchanged as [a-ship.ogg](frontend/public/phonetics/a-ship.ogg) under [CC BY 3.0 US](https://creativecommons.org/licenses/by/3.0/us/).
- [En-uk-a sheep.ogg](https://commons.wikimedia.org/wiki/File:En-uk-a_sheep.ogg) by Association Shtooka, Judith Franck. Bundled unchanged as [a-sheep.ogg](frontend/public/phonetics/a-sheep.ogg) under [CC BY 3.0 US](https://creativecommons.org/licenses/by/3.0/us/).

## Materials with unverified redistribution rights

The following material is outside FluentTube’s MIT grant. Exclude it from redistribution unless you can establish permission for the intended use.

- **Synthetic speech.** The [123 MP3s](backend/app/content/audio/) comprise 115 course takes and eight pilot examples. Project records identify en-GB-RyanNeural for most examples, en-GB-SoniaNeural in D58 and en-US-GuyNeural for American comparisons in D56, D57 and D59. Verify the generation records, service terms and rights to the scripts and outputs. The speech client’s licence alone does not establish permission to redistribute the recordings.
- **Illustrations.** Project records describe the three WebP illustrations in [phonetics](frontend/public/phonetics/) as generated. The generation terms and input rights remain unverified. The source, creator and permission record for [at-school.webp](frontend/public/grammar/at-school.webp) also remain unverified.
- **Teaching material.** Check authorship, adaptations, examples and permissions for lesson text and readings, including those stored in TypeScript, Python and JSON. A reference link alone does not establish redistribution rights.

## Separately installed software and models

Dependencies, model downloads and external services retain their own terms. Review the [dependency inventory](docs/inventory.md#installed-or-downloaded-separately) before bundling them, particularly GPL-licensed components, NVIDIA runtime packages and the selected FFmpeg build. A licence for the application code does not establish permission to distribute a complete installation.
