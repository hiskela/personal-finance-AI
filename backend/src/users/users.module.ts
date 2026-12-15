import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from './schemas/user.schema';
import { UsersService } from './users.service';
import { FinancialRecord, FinancialRecordSchema } from './schemas/financial-record.schema';
import { FinancialRecordsService } from './financial-records.service';
import { FinancialRecordsController } from './financial-records.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CsrfGuard } from '../auth/guards/csrf.guard';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { PassportModule } from '@nestjs/passport';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }, { name: FinancialRecord.name, schema: FinancialRecordSchema }]),
    PassportModule.register({ defaultStrategy: 'jwt' }),
  ],
  providers: [UsersService, FinancialRecordsService, JwtAuthGuard, CsrfGuard, JwtStrategy],
  controllers: [FinancialRecordsController],
  exports: [UsersService, FinancialRecordsService, MongooseModule],
})
export class UsersModule {}
