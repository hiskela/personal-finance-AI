import { BadRequestException, NotFoundException } from '@nestjs/common';
import { FinancialRecordsService } from './financial-records.service';

describe('FinancialRecordsService ownership and validation', () => {
  const owner = '507f1f77bcf86cd799439011';
  const model = {
    find: jest.fn(() => ({ sort: jest.fn(() => ({ lean: jest.fn(() => ({ exec: jest.fn().mockResolvedValue([]) })) })) })),
    create: jest.fn(),
    findOneAndUpdate: jest.fn(() => ({ lean: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(null) })) })),
    deleteOne: jest.fn(() => ({ exec: jest.fn().mockResolvedValue({ deletedCount: 0 }) })),
  };
  const service = new FinancialRecordsService(model as never);

  it('filters list queries by owner and kind', async () => {
    await service.list(owner, 'income');
    expect(model.find).toHaveBeenCalledWith({ ownerId: expect.anything(), kind: 'income' });
  });

  it('prevents editing or deleting another user record', async () => {
    await expect(service.update(owner, 'account', '507f1f77bcf86cd799439012', { name: 'x' })).rejects.toThrow(NotFoundException);
    await expect(service.remove(owner, 'account', '507f1f77bcf86cd799439012')).rejects.toThrow(NotFoundException);
    expect(model.findOneAndUpdate).toHaveBeenCalledWith(expect.objectContaining({ ownerId: owner, kind: 'account' }), expect.anything(), expect.anything());
    expect(model.deleteOne).toHaveBeenCalledWith(expect.objectContaining({ ownerId: owner, kind: 'account' }));
  });

  it('rejects negative financial values', async () => {
    expect(() => service.create(owner, 'savings', { amount: -1 })).toThrow(BadRequestException);
  });
});
