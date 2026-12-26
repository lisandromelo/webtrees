# Família Melo

O fork usa webtrees 2.3.0-dev, esquema 46. A referência de continuidade é feature/family-visitor-links, a partir de 9b95f5a058. Consulte AGENTS.md para o Docker local em http://127.0.0.1:8093 e README.md para a arquitetura original.

O tema modules_v4/familia usa TreeGraph.php e resources/js/tree.js para apresentar ascendentes, descendentes e ampulheta no site. A PWA em pwa/ tem implementação própria, com identificação por busca ou cartão, parentesco, fotos, memórias e quiz. A identidade escolhida orienta a navegação.

O módulo family-visitor-links administra convites temporários por árvore. app/Auth.php, app/Tree.php e a sessão participam do controle de acesso. A PWA consome GEDCOM filtrado pelo conector versionado em scripts/pwa-integration/melo-pwa/. A instalação local ignorada em modules_v4/melo-pwa/ deve conter module.php, Scope.php e Access.php dessa origem. Confira com diff -qr entre os diretórios.

O módulo melo-pwa-photos usa a mesma autorização para retratos, galeria e mosaico. A configuração privada fica em data/melo-pwa-config.php. Consulte o README do módulo para os limites e testes de privacidade.
