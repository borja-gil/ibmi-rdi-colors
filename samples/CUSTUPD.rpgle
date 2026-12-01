     H DEBUG DATEDIT(*YMD)
     FCUSTOMER  UF   E           K DISK    INFSR(*PSSR)
     D wTotal          S              9  2
     D wList           S             10    DIM(20) CTDATA PERRCD(1)
     D LDA            UDS
     D  LDCOD                  1      3  0
      * Update the customer balance
     C     CUSKEY        CHAIN     CUSTREC                            90
     C     *IN90         IFEQ      '0'
     C                   EVAL      CUSBAL = CUSBAL + wTotal
     C                   UPDATE    CUSTREC
     C                   ELSE
     C                   CALL      'ERRMSG'
     C                   PARM      'CUS0001'     WMSGID            7
     C                   ENDIF
     C                   if        CUSBAL > 1000 and CUSSTS <> 'X'
     C                   exsr      Notify
     C                   endif
          if wTotal = 0;
             *in50 = *on;
          endif;
     C                   SETON                                        LR
