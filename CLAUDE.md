# admfinan
App pessoal de finanças e organização. HTML, CSS e JS puros, sem build
nem framework. Login e dados no Supabase.

# Arquivos
- index.html: telas, uma <section> por módulo
- script.js: quase toda a lógica (muito grande)
- calculator.js: calculadora
- supabase-schema.sql: tabela e regras de acesso (RLS)
- tests/: testes com node:test

# Comandos
- Testar: node --test

# Regras
- Responda em português, curto e direto
- NÃO leia script.js inteiro: busque a função e leia só o trecho
- Ignore index.zip (versão antiga)
- Altere só o que foi pedido, sem adicionar bibliotecas
- Rode os testes depois de mudar a lógica
- Trabalhe em uma branch, nunca direto na principal
- Nunca coloque chave secret ou service_role no código
- Não enfraqueça as regras de RLS