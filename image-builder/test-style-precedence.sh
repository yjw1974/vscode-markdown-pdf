#!/bin/sh
set -eu
mkdir -p /tmp/style-precedence/docs
cd /tmp/style-precedence/docs
printf '@startuml\n!include ../plantumlstyle.iuml\nAlice -> Bob: test\n@enduml\n' > /tmp/style-precedence/diagram.puml
java -jar /opt/markdown-pdf/plantuml.jar -tsvg -pipe < /tmp/style-precedence/diagram.puml > /tmp/style-precedence/shared.svg
grep -qi 'F5F5F5' /tmp/style-precedence/shared.svg
printf 'skinparam participantBackgroundColor #FF00FF\n' > /tmp/style-precedence/plantumlstyle.iuml
java -jar /opt/markdown-pdf/plantuml.jar -tsvg -pipe < /tmp/style-precedence/diagram.puml > /tmp/style-precedence/local.svg
if ! grep -Eqi '#(FF00FF|F0F)' /tmp/style-precedence/local.svg; then
  grep -o 'fill="#[A-Fa-f0-9]*"' /tmp/style-precedence/local.svg | sort -u
  exit 1
fi
printf '@startuml\n!include plantumlstyle.iuml\nAlice -> Bob: test\n@enduml\n' > /tmp/style-precedence/diagram-direct.puml
java -jar /opt/markdown-pdf/plantuml.jar -tsvg -pipe < /tmp/style-precedence/diagram-direct.puml > /tmp/style-precedence/direct-shared.svg
grep -qi 'F5F5F5' /tmp/style-precedence/direct-shared.svg
printf 'skinparam participantBackgroundColor #00FF00\n' > /tmp/style-precedence/docs/plantumlstyle.iuml
java -jar /opt/markdown-pdf/plantuml.jar -tsvg -pipe < /tmp/style-precedence/diagram-direct.puml > /tmp/style-precedence/direct-local.svg
grep -Eqi '#(00FF00|0F0)' /tmp/style-precedence/direct-local.svg
printf 'Shared fallback and project override verified.\n'
