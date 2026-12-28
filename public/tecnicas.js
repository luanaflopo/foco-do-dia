// Técnicas de foco do app. Pode editar à vontade: mude textos e minutos, ou copie um bloco para criar outra.
// tipo "ciclo":  foco com tempo fixo, depois pausa.
// tipo "livre":  o relógio conta para cima e você para quando quiser. A pausa é uma parte do tempo focado.
//                "aviso" (opcional) toca um som quando chega naquele minuto, sem interromper.
// tipo "tarefa": o ciclo dura o tempo estimado que falta na tarefa.
// longa e cada:  pausa longa e de quantos em quantos ciclos ela vem (cada: 0 = nunca).
// meta:          ciclos por dia. Não mude o "id" de uma técnica já usada: é ele que liga o histórico.
const TECNICAS = [
  { id: 'pomodoro', nome: 'Pomodoro', tipo: 'ciclo', foco: 25, pausa: 5, longa: 15, cada: 4, meta: 8,
    resumo: 'Blocos curtos com pausas frequentes.', boa: 'Boa para tarefas chatas ou dias de pouca concentração.' },
  { id: 'cinco', nome: 'Só 5 minutos', tipo: 'livre', aviso: 5, foco: 25, meta: 4,
    resumo: 'Combine consigo mesma de fazer só 5 minutos. No aviso, você para sem culpa ou segue no embalo.', boa: 'Boa para quando começar é a parte difícil.' },
  { id: 'flow', nome: 'Flowtime', tipo: 'livre', foco: 45, meta: 4,
    resumo: 'Sem alarme: trabalhe até a atenção cair. A pausa é um quinto do tempo que você focou.', boa: 'Boa para escrever, criar e tudo que o alarme atrapalha.' },
  { id: 'caixa', nome: 'Timeboxing', tipo: 'tarefa', foco: 25, pausa: 10, longa: 0, cada: 0, meta: 5,
    resumo: 'Cada tarefa ganha uma caixa com o tempo que você estimou. Acabou a caixa, acabou a vez dela.', boa: 'Boa para tarefas que se esticam sem fim.' },
  { id: '5010', nome: '50/10', tipo: 'ciclo', foco: 50, pausa: 10, longa: 30, cada: 3, meta: 5,
    resumo: 'O pomodoro em dobro, com menos interrupções.', boa: 'Boa para estudar e para processos longos.' },
  { id: '5217', nome: '52/17', tipo: 'ciclo', foco: 52, pausa: 17, longa: 0, cada: 0, meta: 4,
    resumo: 'Quase uma hora de foco e uma pausa generosa de verdade.', boa: 'Boa para quem termina o dia esgotada.' },
  { id: 'profundo', nome: 'Bloco profundo', tipo: 'ciclo', foco: 90, pausa: 20, longa: 0, cada: 0, meta: 2,
    resumo: 'Um mergulho de 90 minutos em uma coisa só, com celular longe.', boa: 'Boa para o trabalho mais difícil do dia.' },
];
