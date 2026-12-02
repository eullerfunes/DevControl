# DevControl — Smart Sistem Technology

Central de gestão de sistemas, clientes, melhorias, financeiro e evolução.

## Executar
Sirva os arquivos estáticos em um servidor HTTP local (por exemplo, `python -m http.server 8080`) e acesse `http://localhost:8080`. Em produção, HTTPS é necessário para Web Crypto.

## Produção
https://devcontrol-smart-system.vercel.app

## Versão 2
- Identidade original Smart Sistem e animações com suporte a movimento reduzido.
- Cofre local AES-GCM 256, PBKDF2 SHA-256 (600.000 iterações), sal e IV aleatórios. A senha não sai do navegador.
- Migração dos dados locais da v1 no primeiro acesso; exportação JSON não criptografada. Não há recuperação automática de senha.

Ainda não possui autenticação de servidor, banco Supabase, sincronização entre dispositivos, integração Git automática na Vercel ou monitoramento contínuo. Não armazenar credenciais de infraestrutura. Recomenda-se manter este repositório privado.
