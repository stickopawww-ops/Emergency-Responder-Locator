package com.cebu.emergency;

import java.sql.Types;
import org.hibernate.community.dialect.SQLiteDialect;

public class EmergencySqliteDialect extends SQLiteDialect {
    @Override
    public boolean equivalentTypes(int typeCode1, int typeCode2) {
        boolean integerStorageTypes =
            (typeCode1 == Types.INTEGER || typeCode1 == Types.BIGINT)
                && (typeCode2 == Types.INTEGER || typeCode2 == Types.BIGINT);
        return integerStorageTypes || super.equivalentTypes(typeCode1, typeCode2);
    }
}
