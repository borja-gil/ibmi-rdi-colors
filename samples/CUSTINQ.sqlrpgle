**free
//*****************************************************************
// CUSTINQ - Customer inquiry
//*****************************************************************
  ctl-opt datfmt(*ISO) decedit('0.') actgrp(*caller)
          option(*srcstmt: *nodebugio);

  dcl-f   customer   keyed usage(*input);

  dcl-pi  custinq;
          pCusId                       packed(10:0);
          pFound                       ind options(*nopass);
  end-pi;

  dcl-s   wName       varchar(30) inz('');
  dcl-s   wCount      int(10) inz(0);

  // Read the customer
  chain (pCusId) customer;
  if %found(customer) and cussts <> 'X';
     wName = %trim(cusnam);
     exsr CountOrders;
  else;
     clear wName;
  endif;

  if %parms() >= %parmnum(pFound);
     pFound = (wCount > 0);
  endif;
  return;

  begsr CountOrders;
     exec sql select count(*) into :wCount
                from orders
               where ordcus = :pCusId and ordsts = 'A';
  endsr;
