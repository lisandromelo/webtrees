# Continuidade

O tema Família, os convites e a PWA estão implementados. A validação local cobriu cinco arquivos de testes da PWA e oito casos do relatório Indivíduos Relacionados, incluindo ciclos. O teste de ciclos usa uma sessão de administrador e SQLite em memória.

1. Validar no navegador o convite, a expiração e a revogação. Conferir o bloqueio de GEDCOM e fotografias após revogação e o isolamento entre árvores.
2. Comparar tema e PWA em celular e desktop. Exercitar múltiplas uniões, árvores grandes, zoom e escolha de identidade. Conferir os brasões locais ainda sem referência no tema.
3. Executar a suíte completa em ambiente descartável e revisar alterações no núcleo antes de integrar upstream/main.
4. Revisar o commit candidato e simular a publicação conforme DEPLOY.md.

Comandos na raiz do projeto

```sh
node --test pwa/tests/*.cjs
docker compose -f docker/compose.yaml exec -T app php vendor/bin/phpunit --no-coverage --do-not-cache-result tests/Unit/Module/RelatedIndividualsReportModuleTest.php
```
