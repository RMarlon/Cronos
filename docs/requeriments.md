# Sistema que gerencia o tempo de corrida

## Objetivo
Marcar o tempo de corrida em KM/h, assim como a hora e data de ínicio e fim

## Usuários do sistema
 - Qualquer pessoa que deseja se exercitar

## Problemas encontrados
 - Falta de um sistema que marque o tempo de corrida
 - Não saber o tempo percorrido.
 - Não saber quantos KM/h percorrido.

## Requisitos Funcionais
 - RF01 - Iniciar Corrida
 - RF02 - Pausar e retornar corrida
 - RF03 - Finalizar Corrida
 - RF04 - Registrar distância
 - RF05 - Calcular pace / velocidade média
 - RF06 - Histórico de corrida
 - RF07 - Classificação da corrida
 - RF08 - Resumo estatístico

## Requisitos Não Funcionais
 - RNF01 - O sistema irá funcionar em dispositivéis móveis.
 - RNF02 - O tempo de resposta deve ser inferior a 2 segundos.

## Regras de Negócio
 - RN01 - Caucular a latitude e longitude
 - RN02 - Usar a fórmula Haversine de para fazer o calculo
 - RN03 - Calculo usando o raio da terra