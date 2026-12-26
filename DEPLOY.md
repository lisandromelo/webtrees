# Hostinger

O script scripts/atualizar-hostinger.sh exporta um commit. Confira git status e git log -1. Arquivos locais fora do commit ficam fora da publicação. Verifique o backup do site e banco e confirme a árvore de destino. O conector usa tree1 localmente e nascimentomelo por padrão na Hostinger.

Escolha a simulação adequada na raiz do projeto.

```sh
bash scripts/atualizar-hostinger.sh --dry-run --ref HEAD
bash scripts/atualizar-hostinger.sh --dry-run --pwa-only --ref HEAD
```

A publicação geral inclui o tema, preserva data/ e mantém vendor/ quando composer.lock coincide. Ela verifica a tabela de convites e pode alterar o banco. O modo --pwa-only atualiza a PWA e os três módulos de integração sem exclusões ou alterações no banco. Para instalar configuração ausente nesse modo, confira as referências da árvore antes de usar --pwa-config com o arquivo privado.

Revise os caminhos e exclusões. Após autorização de produção, substitua --dry-run por --live com o mesmo escopo e hash revisado. Confira a árvore, a mídia, o acesso autorizado e a revogação. Registre o hash publicado. Em caso de regressão, simule a publicação do commit anterior e avalie separadamente a compatibilidade do banco.
