<?php
// Copiar como data/melo-pwa-config.php na instalação webtrees; nunca versionar dados reais.
return [
    'tree' => 'NOME_DA_ARVORE',
    'roots' => [
        ['xref' => 'XREF_DA_PRIMEIRA_REFERENCIA'],
        ['xref' => 'XREF_DA_SEGUNDA_REFERENCIA'],
        // Alternativa: ['name' => 'Nome completo e exato'] para cada referência;
        // o módulo falha se houver ambiguidade ou o casal não estiver conectado.
    ],
];
