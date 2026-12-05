/**
 * Glossário das métricas do PaceRest: o que é, como o app calcula e como ler.
 * Usado nas explicações de primeiro uso (Card `info`) e no onboarding.
 */
export interface MetricInfo {
  title: string;
  /** o que é, em uma frase */
  what: string;
  /** como o PaceRest calcula */
  how: string;
  /** como interpretar / o que fazer */
  read: string;
}

export const METRICS = {
  vo2: {
    title: 'VO2máx',
    what: 'Quanto oxigênio o seu corpo consegue usar por minuto e por quilo — o principal indicador do condicionamento aeróbio.',
    how: 'Valor estimado pelo relógio Garmin nas corridas com GPS e FC; o app mostra a tendência e compara com 30 dias atrás.',
    read: 'Sobe devagar (cerca de 1 ponto por mês já é ótimo). Quedas curtas acontecem com calor, cansaço ou pausa nos treinos.',
  },
  hrv: {
    title: 'VFC noturna',
    what: 'Variabilidade da frequência cardíaca durante o sono: a variação natural entre um batimento e outro.',
    how: 'Média da VFC noturna do Garmin; a comparação com a sua linha de base usa escala logarítmica, como nos estudos de monitoramento.',
    read: 'Compare só com você mesmo. Abaixo da sua faixa normal por vários dias sugere estresse ou recuperação incompleta.',
  },
  rhr: {
    title: 'FC de repouso',
    what: 'Seus batimentos por minuto em repouso completo, medidos pelo relógio.',
    how: 'Média de 7 dias comparada com a sua linha de base de 60 dias. Só vira alerta com alta de 3 bpm ou mais em 2 dos últimos 3 dias.',
    read: 'Cai com o ganho de condicionamento. Alta sustentada pode indicar cansaço, doença, álcool ou noites ruins.',
  },
  volume: {
    title: 'Volume',
    what: 'Quilômetros corridos nos últimos 30 dias.',
    how: 'Soma das corridas importadas; a variação compara com os 30 dias anteriores.',
    read: 'Aumente aos poucos. Saltos grandes de volume estão entre as causas mais comuns de lesão em corredores.',
  },
  sports: {
    title: 'Resumo multiesporte',
    what: 'Tempo, sessões e carga de cada esporte nos últimos 30 dias.',
    how: 'Carga = esforço percebido (RPE, 1 a 10) × minutos, em unidades arbitrárias (UA). Assim corrida, bike, natação e musculação somam na mesma escala.',
    read: 'Use para ver onde está o seu esforço. Musculação e bike também cansam e entram na carga total.',
  },
  recos: {
    title: 'Recomendações',
    what: 'Sugestões de treino, pausa, descanso e sono geradas a partir dos seus dados.',
    how: 'Regras baseadas na literatura (progressão de carga, picos de distância, zonas, recuperação). Alertas aparecem primeiro.',
    read: 'São educativas: ajuste ao que você sente e não substituem orientação médica ou de treinador.',
  },
  vo2Forecast: {
    title: 'Previsão do VO2máx',
    what: 'Para onde o seu VO2máx deve ir nos próximos 30 dias, se o treino continuar parecido.',
    how: 'Tendência dos últimos 60 dias combinada com a relação entre VO2máx e eficiência (velocidade ÷ FC), com intervalo de 95%.',
    read: 'A faixa sombreada mostra a incerteza. Com poucos dados, a confiança fica baixa e a faixa larga.',
  },
  races: {
    title: 'Previsões de prova',
    what: 'O tempo provável hoje em 5 km, 10 km, 15 km, meia e maratona.',
    how: 'Tabelas de Daniels (VDOT) usando o VO2máx do relógio e o seu melhor esforço forte recente. Meia e maratona são corrigidas pelo volume semanal.',
    read: 'É o potencial com preparo e ritmo bem distribuído. A "faixa provável" mostra a margem realista.',
  },
  pace: {
    title: 'Evolução do ritmo',
    what: 'O seu ritmo médio ao longo do tempo, por dia, mês ou ano.',
    how: 'Ritmo de cada corrida; a linha aeróbia usa só corridas leves, com FC abaixo de cerca de 80% da máxima.',
    read: 'Ritmo aeróbio mais rápido com a mesma FC é sinal claro de evolução.',
  },
  sportLoad: {
    title: 'Carga semanal por esporte',
    what: 'A carga de cada semana, separada por esporte.',
    how: 'Soma de RPE × minutos de cada treino, de segunda a domingo.',
    read: 'Prefira semanas que sobem aos poucos, com uma semana mais leve a cada 3 ou 4.',
  },
  rpe: {
    title: 'Esforço percebido (RPE)',
    what: 'Nota de 1 (muito leve) a 10 (máximo) para o quanto cada treino foi duro.',
    how: 'Vem do relógio quando você avalia o treino; senão é estimado pela reserva de FC. Com 10 treinos avaliados, a estimativa se calibra com você.',
    read: 'Avaliar os treinos deixa a carga mais precisa. Toque em um treino para corrigir a nota.',
  },
  load: {
    title: 'Carga aguda e crônica',
    what: 'Aguda = quanto você treinou na última semana; crônica = o que você vem aguentando no último mês.',
    how: 'Médias exponenciais de 7 e 28 dias da carga diária (RPE × minutos). Monotonia e strain seguem o modelo de Foster.',
    read: 'A aguda bem acima da crônica significa progressão rápida. Monotonia alta (> 2) indica dias muito parecidos, sem descanso.',
  },
  spikes: {
    title: 'Picos de distância',
    what: 'Corridas bem mais longas do que a mais longa do mês anterior.',
    how: 'Sinaliza corrida mais de 10% maior que a maior dos 30 dias anteriores (estudo de Frandsen et al., 2025, com 5.200 corredores).',
    read: 'Picos acima de 30% foram associados a mais lesões. Use o limite sugerido para planejar o próximo longão.',
  },
  acwr: {
    title: 'Relação aguda : crônica',
    what: 'A carga da última semana dividida pela carga habitual.',
    how: 'Versão desacoplada: a crônica não inclui a semana atual. Mostrada como contexto, já que estudos recentes não confirmam o poder de prever lesão.',
    read: 'Entre 0,8 e 1,3 é uma progressão estável. Acima de 1,5 a carga subiu muito rápido.',
  },
  zones: {
    title: 'Zonas de FC',
    what: 'Quanto tempo você passa em cada faixa de intensidade, de Z1 (muito leve) a Z5 (máxima).',
    how: 'Zonas por % da FC máxima, agrupadas em leve (Z1–Z3), moderada (Z4) e intensa (Z5).',
    read: 'A maioria dos atletas de endurance faz 75–80% leve. Distribuições polarizada ou piramidal são adequadas.',
  },
  te: {
    title: 'Efeito de treino',
    what: 'Quanto cada treino estimulou o sistema aeróbio e o anaeróbio, de 0 a 5.',
    how: 'Valores calculados pelo relógio Garmin (Firstbeat) em cada atividade.',
    read: '2–3 mantém; 3–4 melhora; acima de 4 é muito exigente. Varie os estímulos ao longo da semana.',
  },
  recovery: {
    title: 'Recuperação × carga',
    what: 'Um índice diário de 0 a 100 que resume como você está se recuperando.',
    how: 'Compara VFC, FC de repouso, sono e estresse com a sua linha de base de 60 dias e cruza com a carga aguda.',
    read: 'Índice caindo enquanto a carga sobe é o sinal para aliviar. O veredito no topo resume o que fazer.',
  },
  sleep: {
    title: 'Sono',
    what: 'Horas dormidas por noite e as fases do sono.',
    how: 'Dados do relógio. As fases (profundo, REM, leve) são estimativas do aparelho e por isso ficam só como informação.',
    read: 'Atletas costumam precisar de 7 a 9 h. A regularidade importa tanto quanto a duração.',
  },
  spo2: {
    title: 'Oximetria (SpO2)',
    what: 'Saturação de oxigênio no sangue durante o sono.',
    how: 'Medida óptica do relógio, comparada com a sua base. Fica fora do índice de recuperação.',
    read: 'Normalmente fica entre 95% e 100%. Quedas isoladas costumam ser ruído da medição; persistentes valem uma conversa com o médico.',
  },
  resp: {
    title: 'Respiração',
    what: 'Respirações por minuto durante o sono.',
    how: 'Medida do relógio, comparada com a sua linha de base.',
    read: 'Costuma ser estável; aumentos podem acompanhar doença ou cansaço.',
  },
  stress: {
    title: 'Estresse',
    what: 'Nível de estresse do dia (0–100), estimado pelo relógio a partir da VFC.',
    how: 'Escala da Garmin: 0–25 repouso, 26–50 baixo, 51–75 médio, 76–100 alto. Conta na recuperação se estiver acima da sua base.',
    read: 'Estresse alto de forma persistente atrapalha a recuperação, mesmo sem treino pesado.',
  },
  bodyBattery: {
    title: 'Body Battery',
    what: 'A "bateria" de energia do Garmin, de 0 a 100.',
    how: 'Mínimo e máximo de cada dia, calculados pelo relógio a partir de VFC, estresse, sono e atividade.',
    read: 'Se você acorda com a bateria baixa por vários dias seguidos, falta recuperação.',
  },
} satisfies Record<string, MetricInfo>;

export type MetricId = keyof typeof METRICS;
export const METRIC_IDS = Object.keys(METRICS) as MetricId[];
