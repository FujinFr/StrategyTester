//! Where the verdicts go: `tokenassessments`, one document per token, and the status of the token. The price at the
//! final one goes to `tokenreturns`.

use std::future::Future;

use mongodb::bson::{self, doc};
use mongodb::error::Error;
use mongodb::{Collection, Database};

use super::{ASSESSMENTS_COLLECTION, TOKEN_RETURNS_COLLECTION, TOKENS_COLLECTION};
use crate::models::{TokenAssessmentDoc, TokenDoc, TokenReturnDoc};
use crate::services::{Assessment, PriceStart};

/// A destination for verdicts: MongoDB in production, a fake in tests.
pub trait AssessmentStorage {
    /// Replaces the verdict given before on the same token.
    fn save(&self, assessment: &Assessment) -> impl Future<Output = Result<(), Error>> + Send;

    /// Has the price of this token read again later. Asked twice, nothing changes.
    fn follow_price(&self, start: &PriceStart) -> impl Future<Output = Result<(), Error>> + Send;
}

#[derive(Debug, Clone)]
pub struct MongoAssessmentStore {
    assessments: Collection<TokenAssessmentDoc>,
    tokens: Collection<TokenDoc>,
    returns: Collection<TokenReturnDoc>,
}

impl MongoAssessmentStore {
    pub fn new(database: &Database) -> Self {
        Self {
            assessments: database.collection(ASSESSMENTS_COLLECTION),
            tokens: database.collection(TOKENS_COLLECTION),
            returns: database.collection(TOKEN_RETURNS_COLLECTION),
        }
    }
}

impl AssessmentStorage for MongoAssessmentStore {
    /// The verdict first: a status without its reasons would explain nothing.
    async fn save(&self, assessment: &Assessment) -> Result<(), Error> {
        let verdict = TokenAssessmentDoc::new(assessment);
        let token = doc! { "mint": &verdict.mint };
        self.assessments
            .update_one(token.clone(), doc! { "$set": bson::to_document(&verdict)? })
            .upsert(true)
            .await?;
        let status = doc! { "$set": { "status": bson::to_bson(&verdict.status)? } };
        self.tokens.update_one(token, status).await?;
        Ok(())
    }

    async fn follow_price(&self, start: &PriceStart) -> Result<(), Error> {
        let doc = TokenReturnDoc::new(start);
        self.returns
            .update_one(
                doc! { "mint": &doc.mint },
                doc! { "$setOnInsert": bson::to_document(&doc)? },
            )
            .upsert(true)
            .await?;
        Ok(())
    }
}
