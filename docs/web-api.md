<img src="../.github/flags/gb.svg" height="14" alt="GB"> English | <img src="../.github/flags/fr.svg" height="14" alt="FR"> [Français](fr/web-api.md)

# Web data API of 2.92

`POST /data?get=<names>` (comma separated), cookie from the login page, `ST2` header from the login
answer. Seen on one R510, 2026-12-03: element names only, no value.

**Never GET on /data**: the answers then come one or two requests late, for every session, until
`racadm racreset soft`. The session logs in with `POST /data/login` (`user`, `password`); `authResult` 0 is success.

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
