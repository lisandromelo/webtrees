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
