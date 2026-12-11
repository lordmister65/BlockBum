# BlockBum — Corrida infinita

Jogo 2D de corrida infinita desenvolvido em **TypeScript + Canvas + Vite**, otimizado para ser leve em navegadores de Smart TVs, computadores e celulares.

## Executar
```bash
npm install
npm run dev
```
Para compilar: `npm run build`.

## Render
Crie um **Static Site** apontando para este repositório:
- Build command: `npm install && npm run build`
- Publish directory: `dist`

## Controles
- **↑ / Espaço:** pular
- **→:** acelerar (segure)
- **←:** frear (segure)
- **Enter / OK:** selecionar nos menus e reiniciar
- **Esc / P:** pausar / retomar
- Em telas sensíveis ao toque, toque na tela durante a corrida para pular.

Controles remotos variam por fabricante: é necessário que o navegador da TV encaminhe os comandos das setas e do OK como eventos de teclado.

## Pontuação
A distância percorrida rende pontos e os obstáculos ultrapassados dão bônus. O recorde fica salvo no `localStorage` daquele navegador (não sincroniza entre dispositivos).

## Áudio
Música e efeitos **originais sintetizados via Web Audio API** (sem arquivos externos). O áudio inicia após a primeira interação do usuário. O botão SOM permite ligar/desligar.

## Conteúdo
- Menu inicial e UI para TVs
- Bloquinho jogável com salto e efeitos visuais
- Obstáculos infinitos (buracos, espinhos, barreiras) com progressão
- Pontuação, recorde persistente, pausa, game over e reinício

## Observações
Esta versão usa Canvas 2D puro em vez de Phaser para reduzir tamanho de download e dependências no navegador da TV. O jogo não exige backend ou banco SQL.
