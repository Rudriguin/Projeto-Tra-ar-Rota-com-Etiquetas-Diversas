<div align="center">

# 📦 → 🗺️ Rota por Etiqueta

**Fotografe as etiquetas. Receba a rota pronta.**

![IA](https://img.shields.io/badge/IA-Claude%20Vision-8a5cf6)
![Netlify](https://img.shields.io/badge/deploy-Netlify-00c7b7)
![Entregas](https://img.shields.io/badge/at%C3%A9-50%20entregas-0b6b3a)

</div>

## ✨ O que faz

| | |
|---|---|
| 🎥 **Câmera no site** | Lê sozinha ao ver um código (ou pelo botão) e apita a cada etiqueta |
| 📸 **Lê a etiqueta** | IA de visão extrai o endereço do destinatário, mesmo com a foto torta |
| 🔎 **Lê códigos** | Código de barras e QR (ZXing) |
| ✅ **Confere o CEP** | Completa rua, bairro e cidade pelo ViaCEP |
| 🧭 **Otimiza o percurso** | Tempo de carro (OSRM) + vizinho mais próximo e 2-opt |
| 🚚 **Guia o entregador** | Abre no Google Maps, por trecho ou parada a parada |

## 📋 Menu

- **Entregas:** lista atual, câmera e rota
- **Rotas:** histórico, com opção de repetir
- **Lugares:** endereços que mais recebem entregas
- **Problemas:** ausente, número errado, acesso difícil; o app avisa quando o endereço volta
- **Salvar local aqui:** corrige a posição no mapa para as próximas rotas

## 🔄 Como funciona

```mermaid
flowchart LR
  A[📸 Foto] --> B[🤖 IA lê o endereço] --> C[✅ Confere CEP] --> D[📍 Localiza] --> E[🧭 Ordena] --> F[🗺️ Google Maps]
```

## 🚀 Começar

```bash
npm install
npm run build
node test.js tela.png   # precisa do Playwright
```

Para publicar, conecte o repositório ao Netlify: o `netlify.toml` já define o build e o AI Gateway dispensa chave de API.

| Variável (opcional) | Para quê |
|---|---|
| `LIMITE_DIARIO` | Máximo de leituras por pessoa a cada 24h (padrão 100) |

## 💰 Custo

Cada foto lida consome créditos de IA da conta do Netlify. No plano grátis, o app para quando os créditos do mês acabam.

## 🔐 Privacidade

- Endereços ficam no `localStorage` do aparelho; **Apagar tudo** limpa a lista.
- A foto vai para a IA; CEP, endereço e coordenadas vão para ViaCEP, OpenStreetMap, OSRM e Google Maps.
- Detalhes em [SECURITY.md](SECURITY.md).

## 📁 Estrutura

```
public/              app web
netlify/functions/   leitura por IA
ml-digitos/          projeto extra: rede neural que reconhece dígitos (FastAPI)
```

## ⚠️ Limites

Foto borrada ou etiqueta manuscrita pode exigir correção manual. Os serviços de mapa são públicos e gratuitos, para uso leve.

## 👤 Login e contas

Login por e-mail com confirmação (Netlify Identity). No painel do Netlify, aba Identity, convide quem vai usar o app, defina "Invite only" e dê o papel `admin` a quem for administrar.

- **Conta e gastos:** cada um vê suas leituras do mês; o administrador vê de todos e libera ou bloqueia contas.
- **Nova conta:** fica bloqueada até o administrador liberar em Conta → Liberar.
- **`LIMITE_DIARIO`** (variável opcional no Netlify): máximo de leituras por pessoa a cada 24h. Padrão: 100.
