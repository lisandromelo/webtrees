# Fotografias da PWA Família Melo

Módulo complementar ao `modules_v4/melo-pwa` já instalado. Usa o mesmo arquivo privado `data/melo-pwa-config.php` e o helper `Scope.php` do conector original. Não exige nova configuração nem altera a árvore. É habilitado por padrão quando o WebTrees detecta o módulo.

## Validação no Docker

Na raiz do repositório:

```sh
docker compose -f docker/compose.yaml exec app php -l modules_v4/melo-pwa-photos/module.php
node pwa/tests/photos.cjs
```

Abra a PWA com uma sessão de gestor. Se as fotografias não carregarem, confira no painel de módulos se “Família Melo — fotografias da PWA (teste)” está habilitado e consulte os logs do PHP. A PWA mantém a genealogia original caso o módulo complementar esteja indisponível.

1. Confira o retrato principal de uma pessoa que possua mídia diretamente vinculada (OBJE).
2. Confira o perfil, as miniaturas, a ampliação e a seção Memórias.
3. Uma pessoa sem fotografia ou com arquivo ausente deve continuar exibindo as iniciais.
4. Confira que mídia restrita, pessoas fora do recorte, arquivos não-imagem, mídia externa e alterações pendentes não aparecem.
5. Em sessão sem login ou sem permissão de gestor, o endpoint de GEDCOM e as URLs de imagens anteriormente emitidas não devem entregar imagens.

A primeira imagem local disponível, entre as mídias diretamente vinculadas e autorizadas, é usada como retrato. As imagens ampliadas são limitadas a 1400 px, preservando a proporção. A galeria não inclui anexos de eventos, documentos não-imagem ou mídias externas. O módulo usa a geração de miniaturas do WebTrees e mantém o controle de marca-d'água da sessão. A lista temporária de referências fica vinculada à sessão autenticada no servidor, a cada imagem são reavaliadas as permissões do registro e da mídia, e nenhuma resposta de imagem é armazenada no cache do navegador/PWA. O limite de segurança é de 100 imagens por pessoa e 5000 vínculos no recorte.

O visualizador apresenta “Pessoas na foto” com os perfis visíveis vinculados ao mesmo arquivo de mídia no WebTrees. A associação usa apenas os vínculos existentes, não reconhecimento facial; mídias copiadas para caminhos diferentes não são agrupadas. O identificador de grupo é opaco, vinculado à sessão, e não revela o nome ou caminho do arquivo.


## Capa em mosaico (1.3.0)

A capa do início solicita uma única imagem, separadamente do GEDCOM, somente após entrar na tela inicial. A mesma sessão autorizada é usada. São escolhidos até 12 retratos principais de pessoas no recorte, ordenados por uma seleção diária determinística; fotografias repetidas são eliminadas. A permissão da pessoa, vínculo e arquivo é novamente conferida, bem como a marca-d'água, antes do uso do cache privado de 24 horas do servidor. O cache depende também das datas de modificação das imagens e da seleção. A resposta não é armazenada pelo navegador ou service worker: o app conserva a imagem em memória apenas na sessão, descartando-a ao trocar para demonstração ou reconectar.

A imagem tem 768 × 512 px, com máximo de 200 KiB. Prefere WebP e utiliza JPEG se o GD não suportar WebP. Sem GD, sem retratos suficientes, com erro de mídia/cache ou com a rota indisponível, mantém a ilustração. O primeiro acesso do dia pode consumir CPU para gerar o mosaico; não bloqueia o GEDCOM nem a seleção de identidade.

### Implantação e validação
- Alterações preparadas sobre `feature/family-visitor-links`, commit `248ccb1f3660febf70847b0ce66908bab5c2e20f`. Aplicar somente se o código instalado corresponder (preferir o patch com `git apply --check`).
- Testar no Docker do projeto: `docker compose -f docker/compose.yaml exec app php -l modules_v4/melo-pwa-photos/module.php`; `node pwa/tests/photos.cjs`.
- Abrir a PWA com sessão autorizada e confirmar que a árvore e a tela inicial carregam normalmente; no inspetor de rede, a rota cover deve responder 200, image/webp ou image/jpeg, até 200 KiB, Cache-Control private/no-store.
- Entrar como visitante autorizado; confirmar a capa; sem sessão ou após revogar o convite, a rota deve retornar 403. Conferir que mídia privada não aparece mesmo após cache ter sido gerado.
- Testar ausência de fotos e desativação do módulo: a ilustração deve permanecer. Testar voltar da árvore ao início e verificar que a mesma sessão não baixa a capa novamente.
- Não exige alteração no banco nem cron. O primeiro acesso autorizado do dia gera sob demanda. Antes de publicar, validar na instalação real.

### Trocar mosaico (1.4.0)

O botão **Trocar mosaico** solicita uma seleção alternativa sem recarregar o GEDCOM. Cada dia oferece até oito variações determinísticas, calculadas a partir da mesma ordem diária e reutilizadas no cache privado. Com poucos retratos disponíveis, existem menos variações e pode haver repetição. O servidor aceita apenas os índices 0–7, revalida a sessão e as imagens em cada solicitação, e mantém o mesmo limite de tamanho. O navegador conserva apenas o mosaico atual na memória. Se a solicitação falhar, a foto anterior permanece na tela.
