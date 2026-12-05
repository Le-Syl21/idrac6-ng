<img src="../../.github/flags/gb.svg" height="14" alt="GB"> [English](../web-api.md) | <img src="../../.github/flags/fr.svg" height="14" alt="FR"> Français

# API de données web de la 2.92

`POST /data?get=<names>` (séparés par des virgules), cookie de la page de connexion, en-tête `ST2` de la réponse de
connexion. Vu sur un R510, 2026-12-03 : noms d'éléments seulement, aucune valeur.

**Jamais de GET sur /data** : les réponses arrivent alors avec une ou deux requêtes de retard, pour chaque session,
jusqu'à `racadm racreset soft`. La session se connecte par `POST /data/login` (`user`, `password`) ; `authResult` 0
signifie succès.

- `temperatures`: fwVersion powerOn sensortype sensorid thresholdSensorList sensor sensorStatus name reading units minWarning maxWarning minFailure maxFailure
- `fans,fansRedundancy`: powerOn sensortype sensorid thresholdSensorList sensor sensorStatus name reading units minWarning maxWarning minFailure maxFailure discreteSensorList
- `voltages`: fwVersion powerOn sensortype sensorid discreteSensorList sensor sensorStatus name reading
- `powerSupplies,psRedundancy,psRedundancyPolicy`: powerOn sensortype sensorid psSensorList sensor sensorStatus location inputWattage fwVersion maxWattage type onlineStatus discreteSensorList name reading redundancyCapability redundancyPolicy
- `intrusion`: fwVersion powerOn sensortype sensorid discreteSensorList sensor sensorStatus name reading
- `batteries`: powerOn sensortype sensorid discreteSensorList sensor sensorStatus name reading
- `systemLevel`: fwVersion powerOn sensortype sensorid thresholdSensorList sensor sensorStatus name reading units minWarning maxWarning minFailure maxFailure
- `powermonitordata`: powermonitordata pmProbeStat pmName pmReading ampReading1 ampReading2 ampReading3 ampReading4 ipowerWatts1 ptsStc1 ptsFtc1 ptsReadingc1 ptsFta1 ptsStmp1 ptsReadinga1 ptsFtw1 ptsReadingw1 pcAveLm pcAveLh pcAveDay pcAveLw pcMaxLm pcMaxLh pcMaxDay pcMaxLw pcMaxPtLm pcMaxPtLh pcMaxPtDay pcMaxPtLw pcMinLm pcMinLh pcMinDay pcMinLw pcMinPtLm pcMinPtLh pcMinPtDay pcMinPtLw hInstantaneous hPeak
- `removableStorage,rmvsRedundancy`: fwVersion powerOn sensortype sensorid remsSensorList sensor sensorStatus location onlineStatus discreteSensorList name reading
- `budgetpowerdata`: budgetpowerdata pbThreshWatts pbPowerUnits minPPCwatts maxPPCwatts pbPScount pbAvailPower pbtEnabled
- `powergraphdata(1)`: fwVersion powerOn powergraphdata powerGperiodW powerInterval startTime recordCount pbThreshWatts pbAvailPower powerData record
- `bootCapFileData`: systemTime bootCapEnabled bootCapDirPath bootCapCount bootCapFname0 bootCapFname1 bootCapFname2 bootCapDate0 bootCapDate1 bootCapDate2 bootSortDate0 bootSortDate1 bootSortDate2
- `activeSessions`: fwVersion sessionList session sessionId userName ipAddress sessionType consoleType isKillable
- `fwSemStatus,fwUpdateState`: fwUpdateState
- `spfwInfo`: fwVersion spfwInfo spfwVer
