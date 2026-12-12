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

## Melhorias de jogabilidade
- **Pulo mais tolerante:** janela curta após sair da borda (coyote time) e comando antecipado de pulo (jump buffer).
- **Controle USB/Bluetooth:** suporte a gamepad padrão (direcional/analógico para acelerar/frear, A ou seta para cima para pular, Start para pausar).
- **Controle remoto:** setas, Enter/OK e Backspace para pausar (quando o navegador permite capturar a tecla).
- **Celular:** botão de pular e pausar na tela; também é possível tocar na área do jogo para pular.
- **HUD:** indicador de velocidade e dica inicial de pulo. Pontuação e recorde permanecem locais ao navegador.

As funções de gamepad e controle remoto dependem das APIs e eventos efetivamente disponíveis no navegador da televisão.
